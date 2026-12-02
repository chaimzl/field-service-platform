using FieldService.Backend.Api;
using FieldService.Backend.Persistence;
using FieldService.Domain;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.SignalR;

namespace FieldService.Backend.Realtime;

/// <summary>
/// The real-time hub of both clients. It only sends: a client has no method to call here, so it
/// cannot pick a recipient or join another user's group. Commands go through the REST API.
/// The hub's own work is presence: who is connected, and telling the dispatchers when it changes.
///
/// עברית: ה-hub של שני הלקוחות לזמן אמת. הוא רק שולח: ללקוח אין כאן מתודה לקרוא לה, ולכן הוא לא יכול
/// לבחור נמען או להצטרף לקבוצה של משתמש אחר. פקודות (commands) עוברות דרך ה-REST API.
/// העבודה של ה-hub עצמו היא נוכחות: מי מחובר, ולהודיע לסדרנים כשזה משתנה.
/// </summary>
[Authorize]
public sealed class EventsHub(Presence presence, RealtimePublisher realtime, BackendDbContext db, TimeProvider clock) : Hub
{
    public const string Path = "/hubs/events";
    public const string DispatchersGroup = "dispatchers";

    public override async Task OnConnectedAsync()
    {
        var actor = Context.User!.ToActor();
        if (actor.IsDispatcher)
        {
            await Groups.AddToGroupAsync(Context.ConnectionId, DispatchersGroup);
        }

        var isFirstConnection = presence.Connected(actor.UserId);
        if (isFirstConnection && !actor.IsDispatcher)
        {
            await realtime.TechnicianPresenceChangedAsync(actor.UserId, online: true, lastSeenAt: null);
        }
    }

    public override async Task OnDisconnectedAsync(Exception? exception)
    {
        var actor = Context.User!.ToActor();
        var wasLastConnection = presence.Disconnected(actor.UserId);
        if (!wasLastConnection)
        {
            return;
        }

        var now = clock.GetUtcNow();
        var user = await db.Users.FindAsync(actor.UserId);
        user?.MarkSeen(now);
        await db.SaveChangesAsync();

        if (!actor.IsDispatcher)
        {
            await realtime.TechnicianPresenceChangedAsync(actor.UserId, online: false, lastSeenAt: now);
        }
    }
}
