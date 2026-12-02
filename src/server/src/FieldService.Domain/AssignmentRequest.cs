namespace FieldService.Domain;

public enum AssignmentRequestStatus
{
    Pending,
    Approved,
    Rejected,
    Withdrawn,
}

/// <summary>
/// A technician's request to take an unassigned event. A dispatcher approves or rejects it;
/// it is also closed automatically when the event goes to someone else or is cancelled.
/// עברית: בקשה (request) של טכנאי לקחת אירוע פנוי. סדרן מאשר או דוחה אותה;
/// היא נסגרת גם אוטומטית כשהאירוע עובר למישהו אחר או מבוטל.
/// </summary>
public sealed class AssignmentRequest
{
    public const int MaxNoteLength = 300;

    private AssignmentRequest() { }

    public int Id { get; private set; }
    public int EventId { get; private set; }
    public int TechnicianId { get; private set; }
    public string? Note { get; private set; }
    public AssignmentRequestStatus Status { get; private set; }
    public DateTimeOffset CreatedAt { get; private set; }
    public DateTimeOffset? DecidedAt { get; private set; }

    /// <summary>
    /// Null when the request was closed automatically, or withdrawn by the technician.
    /// עברית: null כשהבקשה נסגרה אוטומטית, או בוטלה על ידי הטכנאי.
    /// </summary>
    public int? DecidedById { get; private set; }

    public static AssignmentRequest Create(FieldEvent requestedEvent, Actor technician, string? note, DateTimeOffset now)
    {
        if (technician.Role != UserRole.Technician)
        {
            throw ProblemException.Forbidden("Only a technician can ask for an event");
        }

        if (requestedEvent.Status != EventStatus.New)
        {
            throw new ProblemException(ProblemCode.AlreadyAssigned, "The event is already assigned");
        }

        var trimmedNote = string.IsNullOrWhiteSpace(note) ? null : note.Trim();
        if (trimmedNote?.Length > MaxNoteLength)
        {
            throw new ProblemException(ProblemCode.ValidationFailed, $"A note has up to {MaxNoteLength} characters");
        }

        return new AssignmentRequest
        {
            EventId = requestedEvent.Id,
            TechnicianId = technician.UserId,
            Note = trimmedNote,
            Status = AssignmentRequestStatus.Pending,
            CreatedAt = now,
        };
    }

    public void Approve(int? decidedById, DateTimeOffset now) => Close(AssignmentRequestStatus.Approved, decidedById, now);

    public void Reject(int? decidedById, DateTimeOffset now) => Close(AssignmentRequestStatus.Rejected, decidedById, now);

    public void Withdraw(Actor actor, DateTimeOffset now)
    {
        if (TechnicianId != actor.UserId)
        {
            throw ProblemException.Forbidden("Only the technician who asked can withdraw the request");
        }

        Close(AssignmentRequestStatus.Withdrawn, decidedById: null, now);
    }

    /// <summary>
    /// A request is decided once. A second decision is rejected.
    /// עברית: בקשה מוכרעת פעם אחת. הכרעה שנייה נדחית.
    /// </summary>
    public void RequirePending()
    {
        if (Status != AssignmentRequestStatus.Pending)
        {
            throw new ProblemException(ProblemCode.RequestAlreadyDecided, "The request was already handled");
        }
    }

    private void Close(AssignmentRequestStatus status, int? decidedById, DateTimeOffset now)
    {
        RequirePending();
        Status = status;
        DecidedAt = now;
        DecidedById = decidedById;
    }
}
