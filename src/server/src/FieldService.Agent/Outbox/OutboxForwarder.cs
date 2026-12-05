using System.Text.Json;
using FieldService.Agent.Backend;
using Microsoft.EntityFrameworkCore;

namespace FieldService.Agent.Outbox;

/// <summary>
/// Delivers the outbox to the Backend, oldest first, and keeps trying for as long as it takes.
/// While the Backend is down the Agent goes on accepting reports; they wait here.
/// A delivery may repeat (the Agent can stop after sending and before saving "delivered"), so the
/// message id never changes and the Backend answers a repeated report with the event it already has.
/// It calls the Backend only through `IIngestClient`, the client generated from the Backend's document.
///
/// עברית: מוסר את ה-outbox ל-Backend, מהישן לחדש, וממשיך לנסות כמה שיידרש.
/// כשה-Backend למטה, ה-Agent ממשיך לקבל דיווחים; הם מחכים כאן.
/// מסירה עשויה לחזור (ה-Agent יכול לעצור אחרי השליחה ולפני שמירת "נמסר"), ולכן מזהה ההודעה לעולם
/// לא משתנה, וה-Backend עונה לדיווח חוזר עם האירוע שכבר יש לו.
/// הוא קורא ל-Backend רק דרך IIngestClient, הלקוח שנוצר מהמסמך של ה-Backend.
/// </summary>
public sealed class OutboxForwarder(
    IServiceScopeFactory scopes,
    TimeProvider clock,
    ILogger<OutboxForwarder> logger) : BackgroundService
{
    private const int BatchSize = 20;
    private static readonly TimeSpan PollInterval = TimeSpan.FromSeconds(2);
    private static readonly TimeSpan MaxDelay = TimeSpan.FromMinutes(1);
    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);

    protected override async Task ExecuteAsync(CancellationToken stopping)
    {
        using var timer = new PeriodicTimer(PollInterval, clock);
        do
        {
            try
            {
                await using var scope = scopes.CreateAsyncScope();
                var services = scope.ServiceProvider;
                await ForwardDueAsync(services.GetRequiredService<AgentDbContext>(), services.GetRequiredService<IIngestClient>(), stopping);
            }
            catch (Exception exception) when (exception is not OperationCanceledException)
            {
                logger.LogError(exception, "Outbox round failed; it will run again");
            }
        }
        while (await timer.WaitForNextTickAsync(stopping));
    }

    /// <summary>
    /// One round: delivers what is due now. Public so a test can run a round when it wants one.
    /// עברית: סבב אחד: מוסר את מה שהגיע זמנו. ציבורי כדי שבדיקה תוכל להריץ סבב כשהיא רוצה.
    /// </summary>
    public async Task ForwardDueAsync(AgentDbContext db, IIngestClient backend, CancellationToken cancellation)
    {
        var now = clock.GetUtcNow();
        var due = await db.Outbox
            .Where(message => message.Status == OutboxStatus.Pending && message.NextAttemptAt <= now)
            .OrderBy(message => message.ReceivedAt)
            .Take(BatchSize)
            .ToListAsync(cancellation);

        foreach (var message in due)
        {
            var backendIsListening = await ForwardAsync(message, backend, cancellation);
            await db.SaveChangesAsync(cancellation);

            // When the Backend cannot be reached, or does not accept this Agent, there is no point
            // in trying the rest now.
            // עברית: כשאי אפשר להגיע ל-Backend, או שהוא לא מקבל את ה-Agent הזה, אין טעם לנסות עכשיו את השאר.
            if (!backendIsListening)
            {
                break;
            }
        }
    }

    /// <summary>
    /// Returns false when the problem is not this report: the Backend could not be reached at all,
    /// or it does not accept this Agent's key. The generated client throws `IngestApiException` for
    /// every answer other than 200, with the status in it.
    /// עברית: מחזיר false כשהבעיה אינה הדיווח הזה: לא ניתן היה להגיע ל-Backend בכלל,
    /// או שהוא לא מקבל את המפתח של ה-Agent הזה. הלקוח המיוצר זורק IngestApiException על
    /// כל תשובה שאינה 200, והסטטוס בתוכה.
    /// </summary>
    private async Task<bool> ForwardAsync(OutboxMessage message, IIngestClient backend, CancellationToken cancellation)
    {
        try
        {
            var report = JsonSerializer.Deserialize<IncomingEventV1>(message.Payload, Json)
                ?? throw new InvalidOperationException("An outbox message without a payload");
            var result = await backend.DeliverIncomingEventAsync(report, cancellation);
            message.Status = OutboxStatus.Delivered;
            message.DeliveredAt = clock.GetUtcNow();
            message.EventId = result.EventId;
            message.LastError = null;
            return true;
        }
        catch (IngestApiException refused) when (refused.StatusCode is StatusCodes.Status400BadRequest or StatusCodes.Status422UnprocessableEntity)
        {
            // The Backend understood the request and refused this report: trying again changes nothing.
            // עברית: ה-Backend הבין את הבקשה וסירב לדיווח הזה: ניסיון נוסף לא ישנה דבר.
            message.Status = OutboxStatus.Blocked;
            message.LastError = $"Backend answered {refused.StatusCode}";
            logger.LogError("Report {MessageId} was refused by the Backend and is blocked", message.Id);
            return true;
        }
        catch (IngestApiException refused) when (refused.StatusCode is StatusCodes.Status401Unauthorized or StatusCodes.Status403Forbidden)
        {
            // The Backend does not accept this Agent's key. No report will pass until a person fixes
            // the configuration, so this is an error and not one more warning; the reports stay and wait.
            // עברית: ה-Backend לא מקבל את המפתח של ה-Agent הזה. שום דיווח לא יעבור עד שאדם יתקן את
            // ההגדרות, ולכן זו שגיאה ולא עוד אזהרה; הדיווחים נשארים ומחכים.
            logger.LogError(
                "The Backend does not accept this Agent's key (HTTP {Status}). Nothing is delivered until Backend:Key matches the Backend's Ingest:AgentKey",
                refused.StatusCode);
            ScheduleRetry(message, $"Backend does not accept the Agent's key ({refused.StatusCode})");
            return false;
        }
        catch (IngestApiException failed)
        {
            ScheduleRetry(message, $"Backend answered {failed.StatusCode}");
            return true;
        }
        catch (Exception exception) when (exception is HttpRequestException or TaskCanceledException && !cancellation.IsCancellationRequested)
        {
            ScheduleRetry(message, exception.Message);
            return false;
        }
    }

    /// <summary>
    /// Waits longer after each failure (2s, 4s, 8s ...) up to one minute, and never gives up.
    /// עברית: ממתין זמן ארוך יותר אחרי כל כישלון (2, 4, 8 שניות ...) עד דקה, ולעולם אינו מוותר.
    /// </summary>
    private void ScheduleRetry(OutboxMessage message, string error)
    {
        message.Attempts++;
        var delay = TimeSpan.FromSeconds(Math.Min(Math.Pow(2, message.Attempts), MaxDelay.TotalSeconds));
        message.NextAttemptAt = clock.GetUtcNow() + delay;
        message.LastError = error.Length > 500 ? error[..500] : error;
        logger.LogWarning("Report {MessageId} was not delivered ({Error}); next attempt in {Delay}", message.Id, error, delay);
    }
}
