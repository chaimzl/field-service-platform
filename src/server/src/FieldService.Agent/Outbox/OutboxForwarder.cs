using System.Net;
using System.Net.Http.Json;
using System.Text;
using FieldService.IngestContract;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;

namespace FieldService.Agent.Outbox;

public sealed class BackendOptions
{
    public string Url { get; set; } = "";

    /// <summary>
    /// The secret this Agent presents to the Backend.
    /// עברית: הסוד שה-Agent הזה מציג ל-Backend.
    /// </summary>
    public string Key { get; set; } = "";

    /// <summary>
    /// Lets Url be a plain HTTP address. Only for a private network that nobody else can listen on,
    /// like the one between containers on one machine (docker-compose.yml). Anywhere else it stays off.
    /// עברית: מאפשר ל-Url להיות כתובת HTTP רגילה. רק לרשת פרטית שאיש אחר אינו יכול להאזין לה,
    /// כמו הרשת שבין קונטיינרים במחשב אחד (docker-compose.yml). בכל מקום אחר זה נשאר כבוי.
    /// </summary>
    public bool AllowPlainHttp { get; set; }

    /// <summary>
    /// The address of the Backend. A plain HTTP address is refused unless it was allowed on purpose:
    /// the Agent's key and the reports travel on that connection.
    /// עברית: הכתובת של ה-Backend. כתובת HTTP רגילה נדחית, אלא אם הותרה בכוונה:
    /// המפתח של ה-Agent והדיווחים עוברים בחיבור הזה.
    /// </summary>
    public Uri Address()
    {
        var address = new Uri(Url);
        if (address.Scheme != Uri.UriSchemeHttps && !AllowPlainHttp)
        {
            throw new InvalidOperationException(
                "Backend:Url must be an https address (Backend:AllowPlainHttp permits http inside a private network)");
        }

        return address;
    }
}

/// <summary>
/// Delivers the outbox to the Backend, oldest first, and keeps trying for as long as it takes.
/// While the Backend is down the Agent goes on accepting reports; they wait here.
/// A delivery may repeat (the Agent can stop after sending and before saving "delivered"), so the
/// message id never changes and the Backend answers a repeated report with the event it already has.
///
/// עברית: מוסר את ה-outbox ל-Backend, מהישן לחדש, וממשיך לנסות כמה שיידרש.
/// כשה-Backend למטה, ה-Agent ממשיך לקבל דיווחים; הם מחכים כאן.
/// מסירה עשויה לחזור (ה-Agent יכול לעצור אחרי השליחה ולפני שמירת "נמסר"), ולכן מזהה ההודעה לעולם
/// לא משתנה, וה-Backend עונה לדיווח חוזר עם האירוע שכבר יש לו.
/// </summary>
public sealed class OutboxForwarder(
    IServiceScopeFactory scopes,
    IHttpClientFactory httpClients,
    IOptions<BackendOptions> backend,
    TimeProvider clock,
    ILogger<OutboxForwarder> logger) : BackgroundService
{
    public const string HttpClientName = "backend";

    private const int BatchSize = 20;
    private static readonly TimeSpan PollInterval = TimeSpan.FromSeconds(2);
    private static readonly TimeSpan MaxDelay = TimeSpan.FromMinutes(1);

    protected override async Task ExecuteAsync(CancellationToken stopping)
    {
        using var timer = new PeriodicTimer(PollInterval, clock);
        do
        {
            try
            {
                await using var scope = scopes.CreateAsyncScope();
                await ForwardDueAsync(scope.ServiceProvider.GetRequiredService<AgentDbContext>(), stopping);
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
    public async Task ForwardDueAsync(AgentDbContext db, CancellationToken cancellation)
    {
        var now = clock.GetUtcNow();
        var due = await db.Outbox
            .Where(message => message.Status == OutboxStatus.Pending && message.NextAttemptAt <= now)
            .OrderBy(message => message.ReceivedAt)
            .Take(BatchSize)
            .ToListAsync(cancellation);

        foreach (var message in due)
        {
            var backendIsListening = await ForwardAsync(message, cancellation);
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
    /// or it does not accept this Agent's key.
    /// עברית: מחזיר false כשהבעיה אינה הדיווח הזה: לא ניתן היה להגיע ל-Backend בכלל,
    /// או שהוא לא מקבל את המפתח של ה-Agent הזה.
    /// </summary>
    private async Task<bool> ForwardAsync(OutboxMessage message, CancellationToken cancellation)
    {
        try
        {
            using var request = new HttpRequestMessage(HttpMethod.Post, IngestRoutes.Events)
            {
                Content = new StringContent(message.Payload, Encoding.UTF8, "application/json"),
            };
            request.Headers.Add(IngestRoutes.AgentKeyHeader, backend.Value.Key);

            using var response = await httpClients.CreateClient(HttpClientName).SendAsync(request, cancellation);
            if (response.IsSuccessStatusCode)
            {
                var result = await response.Content.ReadFromJsonAsync<IncomingEventResult>(cancellation);
                message.Status = OutboxStatus.Delivered;
                message.DeliveredAt = clock.GetUtcNow();
                message.EventId = result?.EventId;
                message.LastError = null;
                return true;
            }

            // The Backend understood the request and refused this report: trying again changes nothing.
            // עברית: ה-Backend הבין את הבקשה וסירב לדיווח הזה: ניסיון נוסף לא ישנה דבר.
            if (response.StatusCode is HttpStatusCode.BadRequest or HttpStatusCode.UnprocessableEntity)
            {
                message.Status = OutboxStatus.Blocked;
                message.LastError = $"Backend answered {(int)response.StatusCode}";
                logger.LogError("Report {MessageId} was refused by the Backend and is blocked", message.Id);
                return true;
            }

            // The Backend does not accept this Agent's key. No report will pass until a person fixes
            // the configuration, so this is an error and not one more warning; the reports stay and wait.
            // עברית: ה-Backend לא מקבל את המפתח של ה-Agent הזה. שום דיווח לא יעבור עד שאדם יתקן את
            // ההגדרות, ולכן זו שגיאה ולא עוד אזהרה; הדיווחים נשארים ומחכים.
            if (response.StatusCode is HttpStatusCode.Unauthorized or HttpStatusCode.Forbidden)
            {
                logger.LogError(
                    "The Backend does not accept this Agent's key (HTTP {Status}). Nothing is delivered until Backend:Key matches the Backend's Ingest:AgentKey",
                    (int)response.StatusCode);
                ScheduleRetry(message, $"Backend does not accept the Agent's key ({(int)response.StatusCode})");
                return false;
            }

            ScheduleRetry(message, $"Backend answered {(int)response.StatusCode}");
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
