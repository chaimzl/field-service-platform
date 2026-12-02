using System.Text.Json;
using FieldService.Backend.Persistence;
using Microsoft.EntityFrameworkCore;

namespace FieldService.Backend.Notifications;

/// <summary>
/// Sends the Web Push half of the two notification modes. Every second it takes the notifications
/// whose `PushDueAt` has passed:
/// one that the client confirmed meanwhile needs nothing more; any other is sent to each of the
/// user's registered browsers.
/// The work list is the Notifications table itself, so a crash loses nothing: the rows still say
/// what is due. A crash between sending and saving may send a notification twice; the browser
/// shows it once, because the notification id is its `tag`.
/// One worker is enough for one Backend process; several processes would need a lease on the rows.
///
/// עברית: שולח את חצי ה-Push של שני מצבי ההתראה. בכל שנייה הוא לוקח את ההתראות שה-PushDueAt שלהן חלף:
/// התראה שהלקוח אישר בינתיים לא צריכה יותר דבר; כל אחרת נשלחת לכל אחד מהדפדפנים הרשומים של המשתמש.
/// רשימת העבודה היא טבלת Notifications עצמה, כך שקריסה לא מאבדת דבר: השורות עדיין אומרות מה ממתין.
/// קריסה בין השליחה לשמירה עלולה לשלוח התראה פעמיים; הדפדפן מציג אותה פעם אחת, כי מזהה ההתראה הוא ה-tag שלה.
/// worker אחד מספיק לתהליך Backend יחיד; כמה תהליכים יצטרכו נעילה זמנית (lease) על השורות.
/// </summary>
public sealed class PushDeliveryWorker(IServiceScopeFactory scopes, TimeProvider clock, ILogger<PushDeliveryWorker> logger) : BackgroundService
{
    private const int BatchSize = 20;
    private const int MaxAttempts = 5;
    private static readonly TimeSpan PollInterval = TimeSpan.FromSeconds(1);

    protected override async Task ExecuteAsync(CancellationToken stopping)
    {
        using var timer = new PeriodicTimer(PollInterval, clock);
        while (await timer.WaitForNextTickAsync(stopping))
        {
            try
            {
                // A new scope, and so a new DbContext, for every round.
                // עברית: scope חדש, ולכן DbContext חדש, לכל סבב.
                await using var scope = scopes.CreateAsyncScope();
                await DeliverDueAsync(
                    scope.ServiceProvider.GetRequiredService<BackendDbContext>(),
                    scope.ServiceProvider.GetRequiredService<IWebPushSender>(),
                    stopping);
            }
            catch (Exception exception) when (exception is not OperationCanceledException)
            {
                logger.LogError(exception, "Push delivery round failed; it will run again");
            }
        }
    }

    internal async Task DeliverDueAsync(BackendDbContext db, IWebPushSender sender, CancellationToken cancellation)
    {
        var now = clock.GetUtcNow();
        var due = await db.Notifications
            .Where(notification => notification.PushDueAt != null && notification.PushDueAt <= now)
            .OrderBy(notification => notification.PushDueAt)
            .Take(BatchSize)
            .ToListAsync(cancellation);

        foreach (var notification in due)
        {
            await DeliverAsync(db, sender, notification, cancellation);
            await db.SaveChangesAsync(cancellation);
        }
    }

    private async Task DeliverAsync(BackendDbContext db, IWebPushSender sender, Notification notification, CancellationToken cancellation)
    {
        var subscriptions = notification.ReceivedAt is null
            ? await db.PushSubscriptions.Where(subscription => subscription.UserId == notification.UserId).ToListAsync(cancellation)
            : [];

        // Confirmed by the client, or no registered browser: the notification stays in the user's list.
        // עברית: הלקוח אישר קבלה, או שאין דפדפן רשום: ההתראה נשארת ברשימה של המשתמש.
        if (subscriptions.Count == 0)
        {
            notification.PushDueAt = null;
            return;
        }

        var payload = PushPayload.For(notification);
        var anyFailed = false;
        foreach (var subscription in subscriptions)
        {
            switch (await sender.SendAsync(subscription, payload, cancellation))
            {
                case PushResult.Sent:
                    notification.PushSentAt = clock.GetUtcNow();
                    break;
                case PushResult.Gone:
                    db.PushSubscriptions.Remove(subscription);
                    break;
                default:
                    anyFailed = true;
                    break;
            }
        }

        notification.PushAttempts++;
        var retry = anyFailed && notification.PushSentAt is null && notification.PushAttempts < MaxAttempts;
        notification.PushDueAt = retry ? clock.GetUtcNow() + TimeSpan.FromSeconds(Math.Pow(2, notification.PushAttempts)) : null;
    }
}

public static class PushPayload
{
    /// <summary>
    /// The shape the Angular service worker shows without any app code running.
    /// The address is relative, so it opens inside the client the browser was registered from.
    /// The server only says what the notification is about; each client maps it to a screen.
    ///
    /// עברית: המבנה שה-service worker של Angular מציג בלי שקוד האפליקציה רץ.
    /// הכתובת יחסית, ולכן היא נפתחת בתוך הלקוח שממנו הדפדפן נרשם.
    /// השרת רק אומר על מה ההתראה; כל לקוח ממפה אותה למסך.
    /// </summary>
    public static string For(Notification notification)
    {
        var kind = JsonNamingPolicy.CamelCase.ConvertName(notification.Kind.ToString());
        var url = $"notifications/open?kind={kind}";
        if (notification.EventId is { } eventId)
        {
            url += $"&eventId={Application.EventIds.Format(eventId)}";
        }

        return JsonSerializer.Serialize(new
        {
            notification = new
            {
                title = notification.Title,
                body = notification.Body ?? "",
                tag = notification.Id.ToString(),
                data = new { onActionClick = new { @default = new { operation = "navigateLastFocusedOrOpen", url } } },
            },
        });
    }
}
