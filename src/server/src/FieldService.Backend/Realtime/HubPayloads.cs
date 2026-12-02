namespace FieldService.Backend.Realtime;

// The payloads of the hub messages, as listed in contract/openapi.yaml.
// עברית: ה-payloads של הודעות ה-hub, כפי שמפורטים ב-contract/openapi.yaml.

public sealed record EventRef(string EventId);

public sealed record AssignmentRequestRef(string RequestId, string EventId);

public sealed record NotificationRef(string NotificationId);

public sealed record TechnicianPresence(string TechnicianId, bool Online, DateTimeOffset? LastSeenAt);
