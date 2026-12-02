using FieldService.Backend.Persistence;
using FieldService.Backend.Realtime;
using FieldService.Domain;
using Microsoft.EntityFrameworkCore;

namespace FieldService.Backend.Application;

/// <summary>
/// Requests by technicians to take an unassigned event.
/// עברית: בקשות (requests) של טכנאים לקחת אירוע פנוי.
/// </summary>
public sealed class AssignmentRequests(
    BackendDbContext db,
    ICurrentUser currentUser,
    UserDirectory users,
    EventCommands eventCommands,
    Notifier notifier,
    RealtimePublisher realtime,
    TimeProvider clock)
{
    private static readonly TimeSpan DispatcherWindow = TimeSpan.FromHours(24);

    private Actor Actor => currentUser.Actor;

    /// <summary>
    /// A dispatcher sees every pending request and those decided in the last day; a technician sees their own.
    /// עברית: סדרן רואה כל בקשה ממתינה ואת אלה שהוכרעו ביממה האחרונה; טכנאי רואה את הבקשות שלו.
    /// </summary>
    public async Task<List<AssignmentRequest>> ListAsync()
    {
        var since = clock.GetUtcNow() - DispatcherWindow;
        var requests = Actor.IsDispatcher
            ? db.AssignmentRequests.Where(request => request.Status == AssignmentRequestStatus.Pending || request.CreatedAt >= since)
            : db.AssignmentRequests.Where(request => request.TechnicianId == Actor.UserId);

        return await requests.AsNoTracking().OrderByDescending(request => request.CreatedAt).ToListAsync();
    }

    public async Task<AssignmentRequest> CreateAsync(int eventId, string? note)
    {
        var fieldEvent = await db.Events.FirstOrDefaultAsync(e => e.Id == eventId) ?? throw ProblemException.NotFound("Event");
        var request = AssignmentRequest.Create(fieldEvent, Actor, note, clock.GetUtcNow());

        var alreadyAsked = await db.AssignmentRequests.AnyAsync(existing =>
            existing.EventId == eventId && existing.TechnicianId == Actor.UserId && existing.Status == AssignmentRequestStatus.Pending);
        if (alreadyAsked)
        {
            throw new ProblemException(ProblemCode.AlreadyRequested, "You already asked for this event");
        }

        db.AssignmentRequests.Add(request);
        notifier.Add(
            await users.DispatcherIdsAsync(),
            NotificationTexts.AssignmentRequested(fieldEvent, await users.NameOfAsync(Actor.UserId), request.Note));

        await SaveAndPublishAsync(request);
        return request;
    }

    public async Task WithdrawAsync(int requestId)
    {
        var request = await LoadAsync(requestId);
        request.Withdraw(Actor, clock.GetUtcNow());
        await SaveAndPublishAsync(request);
    }

    /// <summary>
    /// Approving is the same command as assigning the event to the technician who asked:
    /// the assignment approves this request and rejects the other requests for the event.
    /// עברית: אישור הוא אותה פקודה כמו הקצאת האירוע לטכנאי שביקש:
    /// ההקצאה מאשרת את הבקשה הזו ודוחה את שאר הבקשות לאותו אירוע.
    /// </summary>
    public async Task<AssignmentRequest> DecideAsync(int requestId, bool approve)
    {
        var request = await LoadAsync(requestId);
        request.RequirePending();

        if (approve)
        {
            var currentVersion = await db.Events.Where(e => e.Id == request.EventId).Select(e => e.Version).SingleAsync();
            await eventCommands.AssignAsync(request.EventId, request.TechnicianId, currentVersion);
        }
        else
        {
            request.Reject(Actor.UserId, clock.GetUtcNow());
            var reason = $"{EventIds.Format(request.EventId)} · {await users.NameOfAsync(Actor.UserId)}";
            notifier.Add([request.TechnicianId], NotificationTexts.RequestRejected(request.EventId, reason));
            await SaveAndPublishAsync(request);
        }

        return await db.AssignmentRequests.AsNoTracking().SingleAsync(decided => decided.Id == requestId);
    }

    private async Task<AssignmentRequest> LoadAsync(int requestId) =>
        await db.AssignmentRequests.FirstOrDefaultAsync(request => request.Id == requestId) ?? throw ProblemException.NotFound("Request");

    private async Task SaveAndPublishAsync(AssignmentRequest request)
    {
        await db.SaveChangesAsync();
        await realtime.AssignmentRequestChangedAsync(request);
        await notifier.AnnounceAsync();
    }
}
