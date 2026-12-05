namespace FieldService.Backend.Realtime;

// The payloads of the hub messages. No route returns them, so ApiDocument adds them to contract/openapi.json.
// עברית: ה-payloads של הודעות ה-hub. אף נקודת קצה לא מחזירה אותם, ולכן ApiDocument מוסיף אותם ל-contract/openapi.json.

public sealed record EventRef(string EventId);

public sealed record AssignmentRequestRef(string RequestId, string EventId);

public sealed record NotificationRef(string NotificationId);

public sealed record TechnicianPresence(string TechnicianId, bool Online, DateTimeOffset? LastSeenAt);
