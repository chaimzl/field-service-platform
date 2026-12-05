using System.Text.Json;
using FieldService.Backend.Persistence;
using Microsoft.EntityFrameworkCore;

namespace FieldService.Backend.Notifications;

/// <summary>
/// Sends the Web Push half of the two notification modes, one round at a time. A round takes the
/// notifications whose `PushDueAt` has passed: one that the client confirmed meanwhile needs nothing
/// more; any other is sent to each of the user's registered browsers.
/// It knows nothing about timers: PushDeliveryWorker runs a round every second, and a test runs one
/// when it wants one.
///
/// עברית: שולח את חצי ה-Push של שני מצבי ההתראה, סבב אחד בכל פעם. סבב לוקח את ההתראות שה-PushDueAt
/// שלהן חלף: התראה שהלקוח אישר בינתיים לא צריכה יותר דבר; כל אחרת נשלחת לכל אחד מהדפדפנים הרשומים
/// של המשתמש.
/// הוא לא יודע דבר על טיימרים: PushDeliveryWorker מריץ סבב בכל שנייה, ובדיקה מריצה סבב כשהיא רוצה.
/// </summary>
public interface IPushDelivery
{
    /// <summary>
    /// Delivers what is due now and returns how many notifications it handled.
    /// עברית: מוסר את מה שהגיע זמנו ומחזיר בכמה התראות הוא טיפל.
    /// </summary>
    Task<int> DeliverDueAsync(CancellationToken cancellation);
}

/// <summary>
/// The work list is the Notifications table itself, so a crash loses nothing: the rows still say
/// what is due. A crash between sending and saving may send a notification twice; the browser
/// shows it once, because the notification id is its `tag`.
/// עברית: רשימת העבודה היא טבלת Notifications עצמה, כך שקריסה לא מאבדת דבר: השורות עדיין אומרות מה ממתין.
/// קריסה בין השליחה לשמירה עלולה לשלוח התראה פעמיים; הדפדפן מציג אותה פעם אחת, כי מזהה ההתראה הוא ה-tag שלה.
/// </summary>
public sealed class PushDelivery(BackendDbContext db, IWebPushSender sender, TimeProvider clock) : IPushDelivery
{
    private const int BatchSize = 20;
    private const int MaxAttempts = 5;

    public async Task<int> DeliverDueAsync(CancellationToken cancellation)
    {
        var now = clock.GetUtcNow();
        var due = await db.Notifications
            .Where(notification => notification.PushDueAt != null && notification.PushDueAt <= now)
            .OrderBy(notification => notification.PushDueAt)
            .Take(BatchSize)
            .ToListAsync(cancellation);

        foreach (var notification in due)
        {
            await DeliverAsync(notification, cancellation);
            await db.SaveChangesAsync(cancellation);
        }

        return due.Count;
    }

    private async Task DeliverAsync(Notification notification, CancellationToken cancellation)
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
