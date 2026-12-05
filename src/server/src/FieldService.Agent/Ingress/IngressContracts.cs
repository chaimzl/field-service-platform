namespace FieldService.Agent.Ingress;

public sealed class AgentOptions
{
    /// <summary>
    /// The name of this Agent, shown next to the source on the event screen.
    /// עברית: השם של ה-Agent הזה, מוצג ליד המקור במסך האירוע.
    /// </summary>
    public string Name { get; set; } = "";

    public List<SourceOptions> Sources { get; set; } = [];
}

/// <summary>
/// A source that may report to this Agent. Each source has its own key, so one can be replaced or
/// shut off without touching the others. Here the list is configuration; in production the keys
/// belong in a secret store and only their hashes are kept.
/// `Format` says what the source sends, and so through which door it may report: `standard` is the
/// Agent's own report (`SourceReport`); any other value is the format of a source adapter.
///
/// עברית: מקור (source) שרשאי לדווח ל-Agent הזה. לכל מקור מפתח משלו, כך שאפשר להחליף או לכבות אחד
/// בלי לגעת באחרים. כאן הרשימה היא הגדרות; בייצור המפתחות שייכים למאגר סודות ונשמר רק ה-hash שלהם.
/// Format אומר מה המקור שולח, ולכן באיזו דלת הוא רשאי לדווח: standard הוא הדיווח של ה-Agent עצמו
/// (SourceReport); כל ערך אחר הוא הפורמט של source adapter.
/// </summary>
public sealed class SourceOptions
{
    public const string StandardFormat = "standard";

    public string Id { get; set; } = "";
    public string Name { get; set; } = "";
    public string ApiKey { get; set; } = "";
    public string Format { get; set; } = StandardFormat;
}

// What a source sends. The source does not say who it is; that comes from its key.
// עברית: מה שמקור שולח. המקור לא אומר מי הוא; זה נגזר מהמפתח שלו.

public sealed record SourceReport(
    string? ExternalEventId,
    string? Title,
    string? Description,
    ReportLocation? Location,
    DateTimeOffset? OccurredAt,
    IReadOnlyList<ReportField>? Fields);

public sealed record ReportLocation(string? Address, double? Latitude, double? Longitude);

public sealed record ReportField(string? Label, string? Value, bool Abnormal = false, bool DispatcherOnly = false);

public sealed record Receipt(Guid ReceiptId, string Status, string? EventId);

public enum IntakeOutcome
{
    /// <summary>
    /// Stored now, or the same report was already stored: the receipt is the same.
    /// עברית: נשמר עכשיו, או שאותו דיווח כבר נשמר: הקבלה זהה.
    /// </summary>
    Accepted,
    Invalid,

    /// <summary>
    /// The source already sent this externalEventId with other content.
    /// עברית: המקור כבר שלח את ה-externalEventId הזה עם תוכן אחר.
    /// </summary>
    Conflict,

    /// <summary>
    /// The report could not be stored now; the source should send it again.
    /// עברית: לא ניתן היה לשמור את הדיווח עכשיו; על המקור לשלוח אותו שוב.
    /// </summary>
    Unavailable,
}

/// <summary>
/// What the intake did with a report. It says nothing about HTTP; the route turns it into an answer.
/// עברית: מה שהקליטה (intake) עשתה עם דיווח. הוא לא אומר דבר על HTTP; נקודת הקצה הופכת אותו לתשובה.
/// </summary>
public sealed record IntakeResult(IntakeOutcome Outcome, Receipt? Receipt = null, string? Error = null)
{
    public static IntakeResult Accepted(Receipt receipt) => new(IntakeOutcome.Accepted, receipt);

    public static IntakeResult Invalid(string error) => new(IntakeOutcome.Invalid, Error: error);
}
