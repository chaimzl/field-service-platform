namespace FieldService.Domain;

public enum EventStatus
{
    New,
    Assigned,
    InProgress,
    WaitingForInfo,
    Done,
    Cancelled,
}

/// <summary>
/// Who may make a status change.
/// עברית: מי רשאי לבצע שינוי סטטוס.
/// </summary>
public enum TransitionActor
{
    Dispatcher,
    Assignee,
    DispatcherOrAssignee,
}

/// <summary>
/// The state machine: from -> to -> who may make the move. Anything missing is not allowed.
/// Assign (new -> assigned) and transfer (-> assigned, another technician) are separate commands
/// of <see cref="FieldEvent"/>, because they also change the assignee.
/// The client keeps a copy for showing buttons (libs/shared/util-events); this one is the authority.
///
/// עברית: מכונת המצבים (state machine): ממצב -> למצב -> מי רשאי לבצע את המעבר. מה שלא מופיע כאן אסור.
/// הקצאה (assign) והעברה (transfer) הן פקודות נפרדות של FieldEvent, כי הן משנות גם את הטכנאי המוקצה.
/// הלקוח מחזיק עותק לצורך הצגת כפתורים; הטבלה הזו היא הסמכות.
/// </summary>
public static class EventStateMachine
{
    private static readonly Dictionary<(EventStatus From, EventStatus To), TransitionActor> Transitions = new()
    {
        [(EventStatus.New, EventStatus.Cancelled)] = TransitionActor.Dispatcher,

        [(EventStatus.Assigned, EventStatus.InProgress)] = TransitionActor.Assignee,
        [(EventStatus.Assigned, EventStatus.Cancelled)] = TransitionActor.Dispatcher,

        [(EventStatus.InProgress, EventStatus.WaitingForInfo)] = TransitionActor.Assignee,
        [(EventStatus.InProgress, EventStatus.Done)] = TransitionActor.DispatcherOrAssignee,
        [(EventStatus.InProgress, EventStatus.Cancelled)] = TransitionActor.Dispatcher,

        [(EventStatus.WaitingForInfo, EventStatus.InProgress)] = TransitionActor.Assignee,
        [(EventStatus.WaitingForInfo, EventStatus.Cancelled)] = TransitionActor.Dispatcher,
    };

    /// <summary>
    /// An active event is still being handled; `Done` and `Cancelled` are final.
    /// עברית: אירוע פעיל (active) עדיין בטיפול; Done ו-Cancelled הם סטטוסים סופיים.
    /// </summary>
    public static bool IsActive(EventStatus status) => status is not (EventStatus.Done or EventStatus.Cancelled);

    /// <summary>
    /// Who may move an event from one status to another, or null when the move does not exist.
    /// עברית: מי רשאי להעביר אירוע מסטטוס אחד לאחר, או null כשהמעבר לא קיים.
    /// </summary>
    public static TransitionActor? WhoMayMove(EventStatus from, EventStatus to) =>
        Transitions.TryGetValue((from, to), out var actor) ? actor : null;
}
