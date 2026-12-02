namespace FieldService.IngestContract;

/// <summary>
/// The message the Agent sends to the Backend for every report it accepted from a source.
/// It says "a report was received", not "an event was created": creating the event is the Backend's decision.
/// `MessageId` stays the same on every retry. `SourceId` + `ExternalEventId` identify the report itself.
/// The `V1` in the name is the version of this contract; a breaking change gets a new type.
///
/// עברית: ההודעה שה-Agent שולח ל-Backend על כל דיווח שקיבל ממקור (source).
/// היא אומרת "התקבל דיווח", לא "נוצר אירוע": יצירת האירוע היא החלטה של ה-Backend.
/// MessageId נשאר זהה בכל ניסיון חוזר. SourceId יחד עם ExternalEventId מזהים את הדיווח עצמו.
/// ה-V1 בשם הוא גרסת החוזה; שינוי שובר מקבל טיפוס חדש.
/// </summary>
public sealed record IncomingEventV1(
    Guid MessageId,
    string SourceId,
    string SourceName,
    string AgentName,
    string ExternalEventId,
    DateTimeOffset OccurredAt,
    DateTimeOffset ReceivedAt,
    string Title,
    string Description,
    IncomingLocation Location,
    IReadOnlyList<IncomingField> Fields);

public sealed record IncomingLocation(string Address, double? Latitude, double? Longitude);

/// <summary>
/// A labelled value of the report. `DispatcherOnly` marks personal details of the reporter.
/// עברית: שדה (field) של הדיווח. DispatcherOnly מסמן פרטים אישיים של המדווח.
/// </summary>
public sealed record IncomingField(string Label, string Value, bool Abnormal = false, bool DispatcherOnly = false);

/// <summary>
/// The Backend's answer. `Duplicate` is true when the report was already stored; the Agent treats both as delivered.
/// עברית: התשובה של ה-Backend. Duplicate הוא true כשהדיווח כבר נשמר; ה-Agent מתייחס לשני המקרים כ"נמסר".
/// </summary>
public sealed record IncomingEventResult(string EventId, bool Duplicate);

public static class IngestRoutes
{
    public const string Events = "/internal/ingest/events";

    /// <summary>
    /// The header that carries the shared secret between the Agent and the Backend.
    /// עברית: ה-header שנושא את הסוד המשותף בין ה-Agent ל-Backend.
    /// </summary>
    public const string AgentKeyHeader = "X-Agent-Key";
}
