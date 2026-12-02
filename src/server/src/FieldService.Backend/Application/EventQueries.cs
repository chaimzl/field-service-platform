using FieldService.Backend.Persistence;
using FieldService.Backend.Realtime;
using FieldService.Domain;
using Microsoft.EntityFrameworkCore;

namespace FieldService.Backend.Application;

/// <summary>
/// What a user may read. A dispatcher sees every event; a technician sees only the events assigned
/// to them, plus the unassigned events they could ask for. The filter is part of the query,
/// not something the client is trusted with.
///
/// עברית: מה משתמש רשאי לקרוא. סדרן רואה כל אירוע; טכנאי רואה רק אירועים שהוקצו לו,
/// ועוד את האירועים הפנויים (unassigned) שהוא יכול לבקש. הסינון הוא חלק מהשאילתה,
/// ולא משהו שסומכים בו על הלקוח.
/// </summary>
public sealed class EventQueries(BackendDbContext db, ICurrentUser currentUser, Presence presence)
{
    private static readonly EventStatus[] FinalStatuses = [EventStatus.Done, EventStatus.Cancelled];

    private Actor Actor => currentUser.Actor;

    /// <summary>
    /// Priority events first, then the newest.
    /// עברית: קודם אירועים בעדיפות (priority), ואחריהם החדשים ביותר.
    /// </summary>
    public async Task<List<FieldEvent>> ListAsync(bool closed)
    {
        var events = db.Events.AsNoTracking().Where(e => FinalStatuses.Contains(e.Status) == closed);
        if (!Actor.IsDispatcher)
        {
            events = events.Where(e => e.AssigneeId == Actor.UserId);
        }

        return await events.OrderByDescending(e => e.Priority).ThenByDescending(e => e.CreatedAt).ToListAsync();
    }

    public Task<List<FieldEvent>> ListUnassignedAsync() =>
        db.Events.AsNoTracking()
            .Where(e => e.Status == EventStatus.New)
            .OrderByDescending(e => e.Priority)
            .ThenByDescending(e => e.CreatedAt)
            .ToListAsync();

    /// <summary>
    /// One event with its history and messages. An event the user may not see is reported as
    /// "not found", so its existence is not revealed either.
    /// עברית: אירוע אחד עם ההיסטוריה וההודעות שלו. אירוע שהמשתמש אינו רשאי לראות מדווח כ"לא נמצא",
    /// כך שגם קיומו לא נחשף.
    /// </summary>
    public async Task<FieldEvent> GetAsync(int eventId)
    {
        var fieldEvent = await db.Events.AsNoTracking()
            .Include(e => e.History)
            .Include(e => e.Messages)
            .AsSplitQuery()
            .FirstOrDefaultAsync(e => e.Id == eventId);

        return fieldEvent is not null && fieldEvent.CanBeSeenBy(Actor) ? fieldEvent : throw ProblemException.NotFound("Event");
    }

    public async Task<Dictionary<int, int>> UnreadCountsAsync(IReadOnlyCollection<int> eventIds) =>
        await db.UnreadCounters.AsNoTracking()
            .Where(counter => counter.UserId == Actor.UserId && eventIds.Contains(counter.EventId))
            .ToDictionaryAsync(counter => counter.EventId, counter => counter.Count);

    /// <summary>
    /// The technicians dashboard: who is connected, who can be reached by Web Push, and their active events.
    /// עברית: לוח הטכנאים: מי מחובר, למי אפשר להגיע בהתראת Push, והאירועים הפעילים של כל אחד.
    /// </summary>
    public async Task<List<TechnicianView>> ListTechniciansAsync()
    {
        var technicians = await db.Users.AsNoTracking().Where(user => user.Role == UserRole.Technician).OrderBy(user => user.Name).ToListAsync();
        var devices = await db.PushSubscriptions.AsNoTracking().ToLookupAsync(subscription => subscription.UserId);
        var activeEvents = await db.Events.AsNoTracking()
            .Where(e => e.AssigneeId != null && !FinalStatuses.Contains(e.Status))
            .Select(e => new { e.Id, AssigneeId = e.AssigneeId!.Value })
            .ToLookupAsync(e => e.AssigneeId, e => e.Id);

        return
        [
            .. technicians.Select(technician => new TechnicianView(
                technician,
                Online: presence.IsConnected(technician.Id),
                PushDeviceName: DeviceNameOf(devices[technician.Id]),
                PushRegistered: devices[technician.Id].Any(),
                ActiveEventIds: [.. activeEvents[technician.Id]])),
        ];
    }

    private static string? DeviceNameOf(IEnumerable<PushSubscription> devices)
    {
        var list = devices.ToList();
        return list.Count switch
        {
            0 => null,
            1 => list[0].DeviceName,
            _ => $"{list.Count} מכשירים",
        };
    }
}

public sealed record TechnicianView(User User, bool Online, bool PushRegistered, string? PushDeviceName, IReadOnlyList<int> ActiveEventIds);

/// <summary>
/// `ToLookupAsync` does not exist in EF Core; this loads the rows and groups them in memory.
/// עברית: ToLookupAsync לא קיים ב-EF Core; כאן טוענים את השורות ומקבצים אותן בזיכרון.
/// </summary>
internal static class LookupExtensions
{
    public static async Task<ILookup<TKey, T>> ToLookupAsync<T, TKey>(this IQueryable<T> query, Func<T, TKey> key) =>
        (await query.ToListAsync()).ToLookup(key);

    public static async Task<ILookup<TKey, TValue>> ToLookupAsync<T, TKey, TValue>(this IQueryable<T> query, Func<T, TKey> key, Func<T, TValue> value) =>
        (await query.ToListAsync()).ToLookup(key, value);
}
