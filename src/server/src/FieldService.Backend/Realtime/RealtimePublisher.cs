using FieldService.Backend.Application;
using FieldService.Backend.Persistence;
using FieldService.Domain;
using Microsoft.AspNetCore.SignalR;

namespace FieldService.Backend.Realtime;

/// <summary>
/// Sends the hub messages (their payloads are in Realtime/HubPayloads.cs). They are thin: ids only. The client
/// reads the data through the REST API, where the caller's permissions are applied in one place.
/// A message is sent after the change was saved, and a lost message is not repeated: every client
/// reloads its lists when its connection comes up.
///
/// עברית: שולח את הודעות ה-hub (ה-payloads שלהן ב-Realtime/HubPayloads.cs). הן רזות: מזהים בלבד. הלקוח קורא
/// את הנתונים דרך ה-REST API, ושם ההרשאות של הקורא מוחלות במקום אחד.
/// הודעה נשלחת אחרי שהשינוי נשמר, והודעה שאבדה לא נשלחת שוב: כל לקוח טוען מחדש את הרשימות שלו
/// כשהחיבור (connection) שלו עולה.
/// </summary>
public sealed class RealtimePublisher(IHubContext<EventsHub> hub)
{
    private IClientProxy Dispatchers => hub.Clients.Group(EventsHub.DispatchersGroup);

    private IClientProxy User(int userId) => hub.Clients.User(userId.ToString());

    public Task EventCreatedAsync(int eventId) =>
        Dispatchers.SendAsync("EventCreated", new EventRef(EventIds.Format(eventId)));

    public async Task EventChangedAsync(FieldEvent changed)
    {
        var payload = new EventRef(EventIds.Format(changed.Id));
        await Dispatchers.SendAsync("EventChanged", payload);
        if (changed.AssigneeId is { } assigneeId)
        {
            await User(assigneeId).SendAsync("EventChanged", payload);
        }
    }

    /// <summary>
    /// For a change only one user can see, such as their own unread counter.
    /// עברית: לשינוי שרק משתמש אחד רואה, כמו מונה ההודעות שלא נקראו שלו.
    /// </summary>
    public Task EventChangedForAsync(int userId, int eventId) =>
        User(userId).SendAsync("EventChanged", new EventRef(EventIds.Format(eventId)));

    /// <summary>
    /// The technician who lost an event is told only that: no details of an event that is no longer theirs.
    /// עברית: לטכנאי שאיבד אירוע מודיעים רק את זה: בלי פרטים של אירוע שכבר אינו שלו.
    /// </summary>
    public Task EventAccessRevokedAsync(int technicianId, int eventId) =>
        User(technicianId).SendAsync("EventAccessRevoked", new EventRef(EventIds.Format(eventId)));

    public async Task AssignmentRequestChangedAsync(AssignmentRequest request)
    {
        var payload = new AssignmentRequestRef(request.Id.ToString(), EventIds.Format(request.EventId));
        await Dispatchers.SendAsync("AssignmentRequestChanged", payload);
        await User(request.TechnicianId).SendAsync("AssignmentRequestChanged", payload);
    }

    public Task TechnicianPresenceChangedAsync(int technicianId, bool online, DateTimeOffset? lastSeenAt) =>
        Dispatchers.SendAsync("TechnicianPresenceChanged", new TechnicianPresence(technicianId.ToString(), online, lastSeenAt));

    public Task NotificationAvailableAsync(Notification notification) =>
        User(notification.UserId).SendAsync("NotificationAvailable", new NotificationRef(notification.Id.ToString()));
}
