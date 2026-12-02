using FieldService.Backend.Persistence;
using FieldService.Backend.Realtime;
using FieldService.Domain;
using Microsoft.Extensions.Options;

namespace FieldService.Backend.Application;

public sealed class NotificationOptions
{
    /// <summary>
    /// How long a connected client has to confirm a notification before it is also sent as Web Push.
    /// עברית: כמה זמן יש ללקוח מחובר לאשר קבלת התראה לפני שהיא נשלחת גם כהתראת Push.
    /// </summary>
    public TimeSpan PushDelay { get; set; } = TimeSpan.FromSeconds(5);
}

public sealed record NotificationContent(NotificationKind Kind, int? EventId, string Title, string? Body);

/// <summary>
/// Creates notifications as part of a command. `Add` only adds rows to the open unit of work, so
/// they are saved together with the change that caused them. `AnnounceAsync` is called after the
/// save and tells the connected recipients over the hub.
///
/// The two notification modes of the system meet here:
/// a connected user is told over the hub and has `PushDelay` to confirm; a user with no open
/// connection is due for Web Push at once. The delivery worker does the sending.
///
/// עברית: יוצר התראות (notifications) כחלק מפקודה. Add רק מוסיף שורות ליחידת העבודה הפתוחה,
/// כך שהן נשמרות יחד עם השינוי שגרם להן. AnnounceAsync נקרא אחרי השמירה ומודיע לנמענים המחוברים דרך ה-hub.
///
/// שני מצבי ההתראה של המערכת נפגשים כאן:
/// משתמש מחובר מקבל הודעה דרך ה-hub ויש לו PushDelay לאשר; משתמש בלי חיבור פתוח
/// זכאי להתראת Push מיד. את השליחה עצמה מבצע ה-worker של המסירה.
/// </summary>
public sealed class Notifier(
    BackendDbContext db,
    Presence presence,
    RealtimePublisher realtime,
    TimeProvider clock,
    IOptions<NotificationOptions> options)
{
    private readonly List<Notification> _added = [];

    public void Add(IEnumerable<int> userIds, NotificationContent content)
    {
        var now = clock.GetUtcNow();
        foreach (var userId in userIds.Distinct())
        {
            var notification = new Notification
            {
                UserId = userId,
                Kind = content.Kind,
                EventId = content.EventId,
                Title = content.Title,
                Body = content.Body,
                CreatedAt = now,
                PushDueAt = presence.IsConnected(userId) ? now + options.Value.PushDelay : now,
            };
            db.Notifications.Add(notification);
            _added.Add(notification);
        }
    }

    public async Task AnnounceAsync()
    {
        foreach (var notification in _added.Where(added => presence.IsConnected(added.UserId)))
        {
            await realtime.NotificationAvailableAsync(notification);
        }

        _added.Clear();
    }

    /// <summary>
    /// Forgets notifications of a command that is about to run again.
    /// עברית: שוכח התראות של פקודה שעומדת לרוץ שוב.
    /// </summary>
    public void Reset() => _added.Clear();
}

/// <summary>
/// The Hebrew text of every notification. One place, so the wording stays consistent.
/// עברית: הטקסט בעברית של כל התראה. מקום אחד, כדי שהניסוח יישאר אחיד.
/// </summary>
public static class NotificationTexts
{
    private static readonly Dictionary<EventStatus, string> StatusNames = new()
    {
        [EventStatus.New] = "חדש",
        [EventStatus.Assigned] = "מוקצה",
        [EventStatus.InProgress] = "בטיפול",
        [EventStatus.WaitingForInfo] = "ממתין למידע",
        [EventStatus.Done] = "הושלם",
        [EventStatus.Cancelled] = "בוטל",
    };

    private static string IdOf(FieldEvent fieldEvent) => EventIds.Format(fieldEvent.Id);

    public static NotificationContent EventCreated(FieldEvent created) =>
        new(NotificationKind.EventCreated, created.Id, created.Title, $"{created.Source.Name} · {created.Location.Address}");

    public static NotificationContent EventAssigned(FieldEvent assigned, string dispatcherName) =>
        new(NotificationKind.EventAssigned, assigned.Id, $"הוקצה לך: {assigned.Title}", $"{assigned.Location.Address} · ע״י {dispatcherName}");

    public static NotificationContent TransferredAway(FieldEvent transferred, string newAssigneeName, string? note, string dispatcherName) =>
        new(NotificationKind.EventTransferredAway, transferred.Id, $"{IdOf(transferred)} הועבר ל{newAssigneeName}", note ?? $"ע״י {dispatcherName}");

    public static NotificationContent TransferredToYou(FieldEvent transferred, string previousAssigneeName, string dispatcherName) =>
        new(NotificationKind.EventTransferredToYou, transferred.Id, $"הועבר אליך: {transferred.Title}", $"מ{previousAssigneeName} · ע״י {dispatcherName}");

    public static NotificationContent StatusChangedByTechnician(FieldEvent changed, string? note, string technicianName) =>
        new(
            NotificationKind.StatusChanged,
            changed.Id,
            $"{IdOf(changed)} עבר ל\"{StatusNames[changed.Status]}\"",
            note is null ? technicianName : $"{technicianName} · {note}");

    public static NotificationContent ClosedByDispatcher(FieldEvent closed, string? note, string dispatcherName) =>
        new(
            NotificationKind.StatusChanged,
            closed.Id,
            $"{IdOf(closed)} {(closed.Status == EventStatus.Cancelled ? "בוטל" : "נסגר")} ע״י {dispatcherName}",
            note ?? closed.Title);

    public static NotificationContent MessageReceived(FieldEvent fieldEvent, string senderName, string text) =>
        new(NotificationKind.MessageReceived, fieldEvent.Id, $"{senderName} · {IdOf(fieldEvent)}", text);

    public static NotificationContent AssignmentRequested(FieldEvent requested, string technicianName, string? note) =>
        new(NotificationKind.AssignmentRequested, requested.Id, $"בקשה מ{technicianName} לקחת את {IdOf(requested)}", note ?? requested.Title);

    public static NotificationContent RequestApproved(int eventId) =>
        new(NotificationKind.AssignmentRequestApproved, eventId, "הבקשה אושרה", $"{EventIds.Format(eventId)} נוסף לרשימה שלך");

    public static NotificationContent RequestRejected(int eventId, string reason) =>
        new(NotificationKind.AssignmentRequestRejected, eventId, "הבקשה לא אושרה", reason);
}
