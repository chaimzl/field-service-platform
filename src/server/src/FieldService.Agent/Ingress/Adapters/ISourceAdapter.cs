namespace FieldService.Agent.Ingress.Adapters;

/// <summary>
/// Turns what one kind of source sends into the Agent's own report (`SourceReport`). A source that
/// cannot send the Agent's report gets an adapter instead of a change to the intake: the adapter only
/// translates, and the report then goes through the same intake as every other (`IReportIntake`).
/// `Format` is the value that a source's configuration (`SourceOptions.Format`) names, so a key of one
/// format cannot report through the door of another.
///
/// עברית: הופך את מה שסוג אחד של מקור שולח לדיווח של ה-Agent עצמו (SourceReport). מקור שאינו יכול
/// לשלוח את הדיווח של ה-Agent מקבל adapter במקום שינוי בקליטה: ה-adapter רק מתרגם, והדיווח עובר
/// אחר כך באותה קליטה כמו כל דיווח אחר (IReportIntake).
/// Format הוא הערך שההגדרות של מקור (SourceOptions.Format) נוקבות בו, כך שמפתח של פורמט אחד
/// לא יכול לדווח דרך הדלת של פורמט אחר.
/// </summary>
public interface ISourceAdapter<in TPayload>
{
    string Format { get; }

    AdaptedReport Adapt(TPayload payload);
}

/// <summary>
/// The report, or why the payload cannot become one (in the source's own terms).
/// עברית: הדיווח, או למה ה-payload לא יכול להפוך לדיווח (במונחים של המקור עצמו).
/// </summary>
public sealed record AdaptedReport(SourceReport? Report, string? Error)
{
    public static AdaptedReport Of(SourceReport report) => new(report, null);

    public static AdaptedReport Invalid(string error) => new(null, error);
}
