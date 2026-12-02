namespace FieldService.Domain;

public sealed record EventLocation(string Address, double? Latitude, double? Longitude);

/// <summary>
/// The external system an event came from. `SourceId` + `ExternalId` identify the report,
/// so the same report is never stored twice.
/// עברית: המקור (source) שממנו הגיע האירוע. SourceId יחד עם ExternalId מזהים את הדיווח,
/// כך שאותו דיווח לא נשמר פעמיים.
/// </summary>
public sealed record EventSource(string SourceId, string Name, string AgentName, string ExternalId);

/// <summary>
/// A labelled value that arrived with an event (a reading, a tag, a reporter).
/// `DispatcherOnly` marks personal details, such as the reporter's phone; technicians do not get them.
/// עברית: שדה (field) - ערך עם תווית שהגיע עם האירוע (קריאה, תג, מדווח).
/// DispatcherOnly מסמן פרטים אישיים, כמו הטלפון של המדווח; טכנאים לא מקבלים אותם.
/// </summary>
public sealed class EventField
{
    public string Label { get; set; } = "";
    public string Value { get; set; } = "";
    public bool Abnormal { get; set; }
    public bool DispatcherOnly { get; set; }
}

/// <summary>
/// One step in an event's life; the history shown in the UI is a list of these.
/// The first one is the creation (`From` is null).
/// עברית: שינוי סטטוס (status change) - צעד אחד בחיי האירוע; ההיסטוריה שמוצגת בממשק היא רשימה של אלה.
/// הראשון הוא היצירה (From ריק).
/// </summary>
public sealed class StatusChange
{
    private StatusChange() { }

    internal StatusChange(DateTimeOffset at, EventStatus? from, EventStatus to, int? actorId)
    {
        At = at;
        From = from;
        To = to;
        ActorId = actorId;
    }

    public int Id { get; private set; }
    public int EventId { get; private set; }
    public DateTimeOffset At { get; private set; }
    public EventStatus? From { get; private set; }
    public EventStatus To { get; private set; }

    /// <summary>
    /// Null when the system made the change (an event received from a source).
    /// עברית: null כשהמערכת ביצעה את השינוי (אירוע שהתקבל ממקור).
    /// </summary>
    public int? ActorId { get; private set; }

    /// <summary>
    /// Set on assign and on transfer: the technician who received the event.
    /// עברית: מוגדר בהקצאה ובהעברה: הטכנאי שקיבל את האירוע.
    /// </summary>
    public int? AssigneeId { get; internal set; }

    /// <summary>
    /// Set on transfer only.
    /// עברית: מוגדר בהעברה בלבד.
    /// </summary>
    public int? PreviousAssigneeId { get; internal set; }

    public string? Note { get; internal set; }
}

/// <summary>
/// One message in the conversation between the dispatchers and the assigned technician.
/// עברית: הודעה אחת בשיחה בין הסדרנים לטכנאי המוקצה.
/// </summary>
public sealed class Message
{
    private Message() { }

    internal Message(Actor sender, string text, DateTimeOffset sentAt)
    {
        SenderId = sender.UserId;
        SenderRole = sender.Role;
        Text = text;
        SentAt = sentAt;
    }

    public int Id { get; private set; }
    public int EventId { get; private set; }
    public int SenderId { get; private set; }
    public UserRole SenderRole { get; private set; }
    public string Text { get; private set; } = "";
    public DateTimeOffset SentAt { get; private set; }
}
