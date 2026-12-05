namespace FieldService.Domain;

/// <summary>
/// The stable reason a request was rejected. The Backend lists it as `ProblemCode` in contract/openapi.json;
/// the API writes each name in snake_case (`VersionConflict` -> `version_conflict`).
/// עברית: הסיבה היציבה לדחיית בקשה (problem). ה-Backend מפרט אותה כ-ProblemCode ב-contract/openapi.json;
/// ה-API כותב כל שם ב-snake_case.
/// </summary>
public enum ProblemCode
{
    InvalidCredentials,
    Forbidden,
    NotFound,
    ValidationFailed,
    InvalidTransition,
    VersionConflict,
    AssignmentChanged,
    AlreadyAssigned,
    AlreadyRequested,
    RequestAlreadyDecided,
    EventClosed,
}

/// <summary>
/// A rejected request. Thrown by the domain and by the application services; the API turns it
/// into an RFC 7807 response.
/// עברית: בקשה שנדחתה (problem). נזרקת מהדומיין ומשירותי האפליקציה; ה-API הופך אותה לתשובת RFC 7807.
/// </summary>
public sealed class ProblemException(ProblemCode code, string message) : Exception(message)
{
    public ProblemCode Code { get; } = code;

    /// <summary>
    /// Set on a version conflict, so the client knows how far behind it is.
    /// עברית: מוגדר בהתנגשות גרסה (version), כדי שהלקוח יידע כמה הוא מפגר.
    /// </summary>
    public int? CurrentVersion { get; init; }

    public static ProblemException NotFound(string what) => new(ProblemCode.NotFound, $"{what} was not found");

    public static ProblemException Forbidden(string message) => new(ProblemCode.Forbidden, message);
}
