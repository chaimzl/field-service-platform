using FieldService.Backend.Persistence;
using FieldService.Domain;

namespace FieldService.Backend.Api;

// The request and response bodies of the REST API. They are the source of the schemas of
// contract/openapi.json, under the same names without `Dto` (see ApiDocument). The nullability is
// part of the contract: a property that may be null, or a parameter with a default value, is optional.
// עברית: גופי הבקשות והתשובות של ה-REST API. הם המקור של הסכמות ב-contract/openapi.json, באותם שמות
// בלי Dto (ראו ApiDocument). ה-nullability היא חלק מהחוזה: שדה שיכול להיות null, או פרמטר עם ערך
// ברירת מחדל, אינו חובה.

public sealed record UserDto(string Id, string Name, UserRole Role);

public sealed record UserRefDto(string Id, string Name);

public sealed record LoginRequest(string Username, string Password);

public sealed record EventLocationDto(string Address, double? Latitude, double? Longitude);

public sealed record EventSourceDto(string Id, string Name, string AgentName, string ExternalId);

public sealed record EventFieldDto(string Label, string Value, bool Abnormal);

public class FieldEventDto
{
    public string Id { get; set; } = "";
    public string Title { get; set; } = "";
    public string Description { get; set; } = "";
    public EventStatus Status { get; set; }
    public bool Priority { get; set; }
    public EventLocationDto Location { get; set; } = null!;
    public EventSourceDto Source { get; set; } = null!;
    public IReadOnlyList<EventFieldDto> Fields { get; set; } = [];
    public UserRefDto? Assignee { get; set; }
    public int Version { get; set; }
    public int AssignmentNumber { get; set; }
    public DateTimeOffset CreatedAt { get; set; }
    public DateTimeOffset? AssignedAt { get; set; }
    public DateTimeOffset? ClosedAt { get; set; }
    public bool Acknowledged { get; set; }
    public int UnreadMessages { get; set; }
}

public sealed class FieldEventDetailsDto : FieldEventDto
{
    public IReadOnlyList<StatusChangeDto> History { get; set; } = [];
    public IReadOnlyList<MessageDto> Messages { get; set; } = [];
}

public sealed record StatusChangeDto(
    string Id,
    DateTimeOffset At,
    EventStatus? From,
    EventStatus To,
    UserRefDto? Actor,
    UserRefDto? Assignee,
    UserRefDto? PreviousAssignee,
    string? Note);

public sealed record MessageDto(string Id, string EventId, UserRefDto Sender, UserRole SenderRole, string Text, DateTimeOffset SentAt);

public sealed record AssignRequest(string TechnicianId, int ExpectedVersion);

public sealed record TransferRequest(string TechnicianId, int ExpectedVersion, string? Note);

public sealed record TransitionRequest(EventStatus To, string? Note, int? ExpectedVersion, int? ExpectedAssignment = null);

public sealed record SetPriorityRequest(bool Priority);

public sealed record SendMessageRequest(string Text);

public sealed record TechnicianDto(
    string Id,
    string Name,
    bool Online,
    DateTimeOffset? LastSeenAt,
    bool PushRegistered,
    string? PushDeviceName,
    IReadOnlyList<string> ActiveEventIds);

public sealed record AssignmentRequestDto(
    string Id,
    string EventId,
    UserRefDto Technician,
    string? Note,
    AssignmentRequestStatus Status,
    DateTimeOffset CreatedAt,
    DateTimeOffset? DecidedAt,
    UserRefDto? DecidedBy);

public sealed record CreateAssignmentRequest(string? Note);

public sealed record DecideAssignmentRequest(bool Approve);

public enum NotificationChannel
{
    Live,
    Push,
    Stored,
}

public sealed record UserNotificationDto(
    string Id,
    NotificationKind Kind,
    string? EventId,
    string Title,
    string? Body,
    DateTimeOffset CreatedAt,
    bool Read,
    NotificationChannel Channel);

public sealed record MarkNotificationsReadRequest(IReadOnlyList<string>? Ids, bool All = false);

public sealed record PushPublicKeyDto(string PublicKey);

public sealed record PushKeys(string P256dh, string Auth);

public sealed record PushSubscriptionRequest(string Endpoint, PushKeys Keys, string? DeviceName);

public sealed record RemovePushSubscriptionRequest(string Endpoint);
