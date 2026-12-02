using FieldService.Backend.Persistence;
using FieldService.Backend.Realtime;
using FieldService.Domain;
using Microsoft.EntityFrameworkCore;

namespace FieldService.Backend.Application;

/// <summary>
/// The commands on an event. Every command has the same shape:
/// load the event, let the domain apply the rule, add the notifications, save everything in one
/// transaction, and only then tell the connected clients.
///
/// עברית: הפקודות (commands) על אירוע. לכל פקודה אותו מבנה:
/// טוענים את האירוע, נותנים לדומיין להחיל את הכלל, מוסיפים את ההתראות, שומרים הכול בטרנזקציה אחת,
/// ורק אז מודיעים ללקוחות המחוברים.
/// </summary>
public sealed class EventCommands(
    BackendDbContext db,
    ICurrentUser currentUser,
    UserDirectory users,
    Notifier notifier,
    RealtimePublisher realtime,
    AfterCommit afterCommit,
    TimeProvider clock)
{
    private readonly List<AssignmentRequest> _settledRequests = [];

    private Actor Actor => currentUser.Actor;

    public Task<FieldEvent> AssignAsync(int eventId, int technicianId, int expectedVersion) =>
        RunAsync(async () =>
        {
            var fieldEvent = await LoadAsync(eventId);
            var technician = await users.RequireTechnicianAsync(technicianId);

            fieldEvent.Assign(Actor, technician.Id, expectedVersion, clock.GetUtcNow());

            await SettlePendingRequestsAsync(fieldEvent, winnerId: technician.Id);
            notifier.Add([technician.Id], NotificationTexts.EventAssigned(fieldEvent, await MyNameAsync()));
            await SaveAndPublishAsync(fieldEvent);
            return fieldEvent;
        });

    public Task<FieldEvent> TransferAsync(int eventId, int technicianId, int expectedVersion, string? note) =>
        RunAsync(async () =>
        {
            var fieldEvent = await LoadAsync(eventId);
            var technician = await users.RequireTechnicianAsync(technicianId);

            var previousAssigneeId = fieldEvent.Transfer(Actor, technician.Id, expectedVersion, note, clock.GetUtcNow());

            // The technicians are fixed here, at the moment of the command. Nobody has to work out
            // later who had the event before.
            // עברית: הטכנאים נקבעים כאן, ברגע הפקודה. אף אחד לא צריך לשחזר אחר כך מי החזיק באירוע קודם.
            var myName = await MyNameAsync();
            var trimmedNote = string.IsNullOrWhiteSpace(note) ? null : note.Trim();
            notifier.Add([previousAssigneeId], NotificationTexts.TransferredAway(fieldEvent, technician.Name, trimmedNote, myName));
            notifier.Add([technician.Id], NotificationTexts.TransferredToYou(fieldEvent, await users.NameOfAsync(previousAssigneeId), myName));

            await SaveAndPublishAsync(fieldEvent);
            await afterCommit.AnnounceAsync(() => realtime.EventAccessRevokedAsync(previousAssigneeId, fieldEvent.Id));
            return fieldEvent;
        });

    public Task<FieldEvent> ChangeStatusAsync(int eventId, EventStatus to, string? note, int? expectedVersion, int? expectedAssignment) =>
        RunAsync(async () =>
        {
            var fieldEvent = await LoadAsync(eventId);

            fieldEvent.ChangeStatus(Actor, to, note, expectedVersion, expectedAssignment, clock.GetUtcNow());

            var trimmedNote = string.IsNullOrWhiteSpace(note) ? null : note.Trim();
            if (!Actor.IsDispatcher)
            {
                notifier.Add(await users.DispatcherIdsAsync(), NotificationTexts.StatusChangedByTechnician(fieldEvent, trimmedNote, await MyNameAsync()));
            }
            else if (fieldEvent.AssigneeId is { } assigneeId)
            {
                notifier.Add([assigneeId], NotificationTexts.ClosedByDispatcher(fieldEvent, trimmedNote, await MyNameAsync()));
            }

            if (to == EventStatus.Cancelled)
            {
                await SettlePendingRequestsAsync(fieldEvent, winnerId: null);
            }

            await SaveAndPublishAsync(fieldEvent);
            return fieldEvent;
        });

    public Task<FieldEvent> SetPriorityAsync(int eventId, bool priority) =>
        RunAsync(async () =>
        {
            var fieldEvent = await LoadAsync(eventId);
            if (fieldEvent.SetPriority(Actor, priority))
            {
                await SaveAndPublishAsync(fieldEvent);
            }

            return fieldEvent;
        });

    public Task AcknowledgeAsync(int eventId) =>
        RunAsync(async () =>
        {
            var fieldEvent = await LoadAsync(eventId);
            if (fieldEvent.Acknowledge(Actor))
            {
                await SaveAndPublishAsync(fieldEvent);
            }

            return fieldEvent;
        });

    public Task<(FieldEvent Event, Message Message)> SendMessageAsync(int eventId, string? text) =>
        RunAsync(async () =>
        {
            var fieldEvent = await LoadAsync(eventId);
            var message = fieldEvent.AddMessage(Actor, text, clock.GetUtcNow());

            // The conversation is between the dispatchers and the assigned technician.
            // עברית: השיחה היא בין הסדרנים לטכנאי המוקצה.
            var dispatcherIds = await users.DispatcherIdsAsync();
            int[] assignee = fieldEvent.AssigneeId is { } assigneeId ? [assigneeId] : [];
            await AddUnreadAsync(fieldEvent.Id, dispatcherIds.Concat(assignee).Where(userId => userId != Actor.UserId));

            notifier.Add(Actor.IsDispatcher ? assignee : dispatcherIds, NotificationTexts.MessageReceived(fieldEvent, await MyNameAsync(), message.Text));
            await SaveAndPublishAsync(fieldEvent);
            return (fieldEvent, message);
        });

    public async Task MarkMessagesReadAsync(int eventId)
    {
        var counter = await db.UnreadCounters.FindAsync(eventId, Actor.UserId);
        if (counter is null or { Count: 0 })
        {
            return;
        }

        counter.Count = 0;
        await db.SaveChangesAsync();
        await realtime.EventChangedForAsync(Actor.UserId, eventId);
    }

    // ── helpers · עזרים ────────────────────────────────────────────────────────────────

    private async Task<FieldEvent> LoadAsync(int eventId) =>
        await db.Events.FirstOrDefaultAsync(e => e.Id == eventId) ?? throw ProblemException.NotFound("Event");

    private Task<string> MyNameAsync() => users.NameOfAsync(Actor.UserId);

    private async Task AddUnreadAsync(int eventId, IEnumerable<int> userIds)
    {
        var counters = await db.UnreadCounters.Where(counter => counter.EventId == eventId).ToDictionaryAsync(counter => counter.UserId);
        foreach (var userId in userIds)
        {
            if (counters.TryGetValue(userId, out var counter))
            {
                counter.Count++;
            }
            else
            {
                db.UnreadCounters.Add(new UnreadCounter { EventId = eventId, UserId = userId, Count = 1 });
            }
        }
    }

    /// <summary>
    /// When an event is assigned or cancelled, the requests that waited for it are closed:
    /// the request of the technician who got the event is approved, every other one is rejected.
    /// עברית: כשאירוע מוקצה או מבוטל, הבקשות (requests) שחיכו לו נסגרות:
    /// הבקשה של הטכנאי שקיבל את האירוע מאושרת, וכל האחרות נדחות.
    /// </summary>
    private async Task SettlePendingRequestsAsync(FieldEvent fieldEvent, int? winnerId)
    {
        var now = clock.GetUtcNow();
        var pending = await db.AssignmentRequests
            .Where(request => request.EventId == fieldEvent.Id && request.Status == AssignmentRequestStatus.Pending)
            .ToListAsync();

        foreach (var request in pending)
        {
            if (request.TechnicianId == winnerId)
            {
                request.Approve(Actor.UserId, now);
                notifier.Add([request.TechnicianId], NotificationTexts.RequestApproved(fieldEvent.Id));
            }
            else
            {
                request.Reject(decidedById: null, now);
                var reason = winnerId is null ? $"{EventIds.Format(fieldEvent.Id)} בוטל" : $"{EventIds.Format(fieldEvent.Id)} הוקצה לטכנאי אחר";
                notifier.Add([request.TechnicianId], NotificationTexts.RequestRejected(fieldEvent.Id, reason));
            }

            _settledRequests.Add(request);
        }
    }

    /// <summary>
    /// Saves, and tells the connected clients once the data can be read (see <see cref="AfterCommit"/>).
    /// עברית: שומר, ומודיע ללקוחות המחוברים ברגע שאפשר לקרוא את הנתונים (ראו AfterCommit).
    /// </summary>
    private async Task SaveAndPublishAsync(FieldEvent fieldEvent)
    {
        await db.SaveChangesAsync();

        await afterCommit.AnnounceAsync(async () =>
        {
            await realtime.EventChangedAsync(fieldEvent);
            foreach (var request in _settledRequests)
            {
                await realtime.AssignmentRequestChangedAsync(request);
            }

            await notifier.AnnounceAsync();
        });
    }

    /// <summary>
    /// Runs a command. When another request changed the same event between our read and our save,
    /// the database refuses the save; the command then runs once more on the fresh event, and the
    /// domain rules decide again. A dispatcher command fails on its `expectedVersion`; a technician
    /// command passes or fails by the new status and assignee.
    ///
    /// עברית: מריץ פקודה. כשבקשה אחרת שינתה את אותו אירוע בין הקריאה שלנו לשמירה שלנו, המסד מסרב לשמירה;
    /// הפקודה רצה אז פעם נוספת על האירוע העדכני, וכללי הדומיין מכריעים מחדש. פקודת סדרן נכשלת על
    /// ה-expectedVersion שלה; פקודת טכנאי עוברת או נכשלת לפי הסטטוס והטכנאי המוקצה החדשים.
    /// </summary>
    private async Task<T> RunAsync<T>(Func<Task<T>> command)
    {
        try
        {
            return await command();
        }
        catch (DbUpdateConcurrencyException)
        {
            db.ChangeTracker.Clear();
            notifier.Reset();
            _settledRequests.Clear();
            return await command();
        }
    }
}
