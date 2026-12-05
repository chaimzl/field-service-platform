namespace FieldService.Domain;

/// <summary>
/// One incident to handle, and the only place that changes its status, assignee and version.
/// Every command checks who gives it and whether the current status allows it, and throws
/// <see cref="ProblemException"/> when it does not. There is no public setter that skips the rules.
///
/// עברית: אירוע אחד לטיפול, והמקום היחיד שמשנה את הסטטוס, הטכנאי המוקצה והגרסה (version) שלו.
/// כל פקודה (command) בודקת מי נותן אותה ואם הסטטוס הנוכחי מאפשר אותה, וזורקת ProblemException אם לא.
/// אין setter ציבורי שעוקף את הכללים.
/// </summary>
public sealed class FieldEvent
{
    public const int MaxNoteLength = 500;
    public const int MaxMessageLength = 1000;

    private readonly List<StatusChange> _history = [];
    private readonly List<Message> _messages = [];

    private FieldEvent() { }

    public int Id { get; private set; }
    public string Title { get; private set; } = "";
    public string Description { get; private set; } = "";
    public EventStatus Status { get; private set; }
    public bool Priority { get; private set; }
    public EventLocation Location { get; private set; } = null!;
    public EventSource Source { get; private set; } = null!;
    public List<EventField> Fields { get; private set; } = [];
    public int? AssigneeId { get; private set; }

    /// <summary>
    /// Grows by one whenever the status, the assignee or the priority changes. Messages do not change it.
    /// A dispatcher command must name the version it was based on; see <see cref="RequireVersion"/>.
    /// עברית: הגרסה (version) גדלה באחד בכל שינוי של הסטטוס, של הטכנאי המוקצה או של העדיפות. הודעות לא משנות אותה.
    /// פקודת סדרן חייבת לציין על איזו גרסה היא התבססה.
    /// </summary>
    public int Version { get; private set; }

    /// <summary>
    /// Grows by one every time the event is given to a technician (assign or transfer).
    /// It names one round of work: a technician's command that was given in an earlier round is
    /// not valid in a later one, even when the same technician holds the event again.
    /// עברית: מספר ההקצאה (assignment number) גדל באחד בכל פעם שהאירוע ניתן לטכנאי (הקצאה או העברה).
    /// הוא מזהה סבב עבודה אחד: פקודה של טכנאי שניתנה בסבב קודם אינה תקפה בסבב מאוחר יותר,
    /// גם כשאותו טכנאי מחזיק שוב באירוע.
    /// </summary>
    public int AssignmentNumber { get; private set; }

    public DateTimeOffset CreatedAt { get; private set; }
    public DateTimeOffset? AssignedAt { get; private set; }
    public DateTimeOffset? ClosedAt { get; private set; }

    /// <summary>
    /// False from the moment the event is assigned until the assigned technician opens it.
    /// עברית: אישור קבלה (acknowledge) - false מרגע ההקצאה ועד שהטכנאי המוקצה פותח את האירוע.
    /// </summary>
    public bool Acknowledged { get; private set; }

    public IReadOnlyList<StatusChange> History => _history;
    public IReadOnlyList<Message> Messages => _messages;

    public bool IsActive => EventStateMachine.IsActive(Status);

    /// <summary>
    /// Creates an event that was received from a source. It starts as `New`, with no assignee.
    /// עברית: יוצר אירוע שהתקבל ממקור (source). הוא מתחיל בסטטוס New, בלי טכנאי מוקצה.
    /// </summary>
    public static FieldEvent Receive(
        string title,
        string description,
        EventLocation location,
        EventSource source,
        IEnumerable<EventField> fields,
        DateTimeOffset now)
    {
        var received = new FieldEvent
        {
            Title = title,
            Description = description,
            Location = location,
            Source = source,
            Fields = [.. fields],
            Status = EventStatus.New,
            Version = 1,
            CreatedAt = now,
            Acknowledged = true,
        };
        received._history.Add(new StatusChange(now, from: null, EventStatus.New, actorId: null));
        return received;
    }

    /// <summary>
    /// A technician may read only events assigned to them, or unassigned events they could ask for.
    /// עברית: טכנאי רשאי לקרוא רק אירועים שהוקצו לו, או אירועים פנויים (unassigned) שהוא יכול לבקש.
    /// </summary>
    public bool CanBeSeenBy(Actor actor) =>
        actor.IsDispatcher || AssigneeId == actor.UserId || Status == EventStatus.New;

    // ── commands · פקודות ──────────────────────────────────────────────────────────────

    /// <summary>
    /// Gives a new event to a technician. The technician does not have to be connected.
    /// עברית: הקצאה (assign) - נותן אירוע חדש לטכנאי. הטכנאי לא חייב להיות מחובר.
    /// </summary>
    public void Assign(Actor actor, int technicianId, int expectedVersion, DateTimeOffset now)
    {
        RequireDispatcher(actor);
        RequireVersion(expectedVersion);
        if (Status != EventStatus.New)
        {
            throw new ProblemException(ProblemCode.AlreadyAssigned, "The event is already assigned");
        }

        var change = MoveTo(EventStatus.Assigned, actor, note: null, now);
        change.AssigneeId = technicianId;
        GiveTo(technicianId, now);
    }

    /// <summary>
    /// Moves an assigned, active event to another technician; the event returns to `Assigned`.
    /// Returns the technician who had it, so the caller can tell them.
    /// עברית: העברה (transfer) - מעביר אירוע מוקצה ופעיל לטכנאי אחר; האירוע חוזר לסטטוס Assigned.
    /// מחזיר את הטכנאי שהחזיק בו, כדי שהקורא יוכל להודיע לו.
    /// </summary>
    public int Transfer(Actor actor, int technicianId, int expectedVersion, string? note, DateTimeOffset now)
    {
        RequireDispatcher(actor);
        RequireVersion(expectedVersion);
        if (AssigneeId is not { } previousAssigneeId || !IsActive)
        {
            throw new ProblemException(ProblemCode.InvalidTransition, "Only an assigned, active event can be transferred");
        }

        if (previousAssigneeId == technicianId)
        {
            throw new ProblemException(ProblemCode.ValidationFailed, "The event is already assigned to this technician");
        }

        var change = MoveTo(EventStatus.Assigned, actor, note, now);
        change.AssigneeId = technicianId;
        change.PreviousAssigneeId = previousAssigneeId;
        GiveTo(technicianId, now);
        return previousAssigneeId;
    }

    /// <summary>
    /// Changes the status along the state machine.
    ///
    /// A dispatcher sends `expectedVersion`. A technician cannot: the technician app queues
    /// several commands in a row without reception (start, wait, resume), every one of them
    /// advances the version, and the app does not know those versions when it queues the next one.
    /// What makes a waiting command of a technician stale is not any change of the event, but a
    /// change of who works on it. So the technician sends `expectedAssignment`: the command is valid
    /// only in the round of work it was given in, and then the status and the assignee decide.
    /// Each role must send its own field; a command without it is refused, and the other field is ignored.
    ///
    /// עברית: משנה את הסטטוס לפי מכונת המצבים.
    ///
    /// סדרן שולח expectedVersion. טכנאי אינו יכול: אפליקציית הטכנאי צוברת בתור כמה פקודות ברצף בלי קליטה
    /// (התחלה, המתנה, חזרה), כל אחת מהן מקדמת את הגרסה, והאפליקציה אינה יודעת את הגרסאות האלה כשהיא
    /// מכניסה לתור את הפקודה הבאה. מה שהופך פקודה ממתינה של טכנאי ללא תקפה אינו כל שינוי באירוע, אלא
    /// שינוי של מי שעובד עליו. לכן הטכנאי שולח expectedAssignment: הפקודה תקפה רק בסבב העבודה שבו ניתנה,
    /// ואז הסטטוס והטכנאי המוקצה מכריעים.
    /// כל תפקיד חייב לשלוח את השדה שלו; פקודה בלעדיו נדחית, והשדה האחר אינו נבדק.
    /// </summary>
    public void ChangeStatus(Actor actor, EventStatus to, string? note, int? expectedVersion, int? expectedAssignment, DateTimeOffset now)
    {
        if (actor.IsDispatcher)
        {
            RequireVersion(expectedVersion
                ?? throw new ProblemException(ProblemCode.ValidationFailed, "A dispatcher must send expectedVersion"));
        }
        else if (expectedAssignment is null)
        {
            throw new ProblemException(ProblemCode.ValidationFailed, "A technician must send expectedAssignment");
        }

        var allowedActor = EventStateMachine.WhoMayMove(Status, to)
            ?? throw new ProblemException(ProblemCode.InvalidTransition, $"\"{Status}\" to \"{to}\" is not a valid transition");

        var isAssignee = AssigneeId == actor.UserId;
        var allowed = allowedActor switch
        {
            TransitionActor.Dispatcher => actor.IsDispatcher,
            TransitionActor.Assignee => isAssignee,
            _ => actor.IsDispatcher || isAssignee,
        };
        if (!allowed)
        {
            throw ProblemException.Forbidden("You may not make this status change");
        }

        if (!actor.IsDispatcher && expectedAssignment != AssignmentNumber)
        {
            throw new ProblemException(ProblemCode.AssignmentChanged, "The event was assigned again after this command was given");
        }

        MoveTo(to, actor, note, now);
        if (!IsActive)
        {
            ClosedAt = now;
        }
    }

    /// <summary>
    /// Marks or unmarks the event as priority. Returns false when nothing changed.
    /// עברית: מסמן את האירוע כעדיפות (priority) או מבטל את הסימון. מחזיר false כששום דבר לא השתנה.
    /// </summary>
    public bool SetPriority(Actor actor, bool priority)
    {
        RequireDispatcher(actor);
        RequireActive();
        if (Priority == priority)
        {
            return false;
        }

        Priority = priority;
        Version++;
        return true;
    }

    /// <summary>
    /// The assigned technician opened the event. Returns false when it was already acknowledged.
    /// עברית: אישור קבלה (acknowledge) - הטכנאי המוקצה פתח את האירוע. מחזיר false אם כבר אושר.
    /// </summary>
    public bool Acknowledge(Actor actor)
    {
        if (AssigneeId != actor.UserId)
        {
            throw ProblemException.Forbidden("Only the assigned technician can acknowledge");
        }

        if (Acknowledged)
        {
            return false;
        }

        Acknowledged = true;
        return true;
    }

    /// <summary>
    /// Adds a message to the conversation. Allowed for dispatchers and for the assigned technician,
    /// while the event is active.
    /// עברית: מוסיף הודעה לשיחה. מותר לסדרנים ולטכנאי המוקצה, כל עוד האירוע פעיל.
    /// </summary>
    public Message AddMessage(Actor actor, string? text, DateTimeOffset now)
    {
        if (!actor.IsDispatcher && AssigneeId != actor.UserId)
        {
            throw ProblemException.Forbidden("Only dispatchers and the assigned technician can write in this event");
        }

        RequireActive();

        var trimmed = text?.Trim() ?? "";
        if (trimmed.Length is 0 or > MaxMessageLength)
        {
            throw new ProblemException(ProblemCode.ValidationFailed, $"A message has 1 to {MaxMessageLength} characters");
        }

        var message = new Message(actor, trimmed, now);
        _messages.Add(message);
        return message;
    }

    // ── rules · כללים ──────────────────────────────────────────────────────────────────

    private StatusChange MoveTo(EventStatus to, Actor actor, string? note, DateTimeOffset now)
    {
        var trimmedNote = string.IsNullOrWhiteSpace(note) ? null : note.Trim();
        if (trimmedNote?.Length > MaxNoteLength)
        {
            throw new ProblemException(ProblemCode.ValidationFailed, $"A note has up to {MaxNoteLength} characters");
        }

        var change = new StatusChange(now, Status, to, actor.UserId) { Note = trimmedNote };
        _history.Add(change);
        Status = to;
        Version++;
        return change;
    }

    private void GiveTo(int technicianId, DateTimeOffset now)
    {
        AssigneeId = technicianId;
        AssignedAt = now;
        AssignmentNumber++;
        Acknowledged = false;
    }

    private static void RequireDispatcher(Actor actor)
    {
        if (!actor.IsDispatcher)
        {
            throw ProblemException.Forbidden("Only a dispatcher can do this");
        }
    }

    private void RequireActive()
    {
        if (!IsActive)
        {
            throw new ProblemException(ProblemCode.EventClosed, "The event is closed");
        }
    }

    /// <summary>
    /// Two dispatchers may act on the same event at the same moment. The second one acted on
    /// an old picture of the event, so the command is rejected and the client reloads.
    /// עברית: שני סדרנים עשויים לפעול על אותו אירוע באותו רגע. השני פעל לפי תמונה ישנה של האירוע,
    /// ולכן הפקודה נדחית והלקוח טוען את האירוע מחדש.
    /// </summary>
    private void RequireVersion(int expectedVersion)
    {
        if (expectedVersion != Version)
        {
            throw new ProblemException(ProblemCode.VersionConflict, "The event changed while you were working on it")
            {
                CurrentVersion = Version,
            };
        }
    }
}
