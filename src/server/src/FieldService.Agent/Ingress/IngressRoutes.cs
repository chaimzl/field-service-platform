using FieldService.Agent.Ingress.Adapters;
using Microsoft.AspNetCore.Mvc;

namespace FieldService.Agent.Ingress;

/// <summary>
/// The doors through which sources report. Each route only translates: the key and the body in, a
/// call to the intake (`IReportIntake`), an HTTP answer out. `202 Accepted` means "the Agent took
/// responsibility for delivering this", not "an event exists". If the report cannot be stored the
/// source gets an error and should send it again with the same id.
/// A source with its own format reports through the door of its adapter (`MapSourceAdapter`).
///
/// עברית: הדלתות שדרכן מקורות מדווחים. כל נקודת קצה רק מתרגמת: המפתח והגוף פנימה, קריאה לקליטה
/// (IReportIntake), תשובת HTTP החוצה. 202 Accepted פירושו "ה-Agent לקח אחריות למסור את זה",
/// לא "קיים אירוע". אם אי אפשר לשמור את הדיווח, המקור מקבל שגיאה ועליו לשלוח אותו שוב עם אותו מזהה.
/// מקור עם פורמט משלו מדווח דרך הדלת של ה-adapter שלו (MapSourceAdapter).
/// </summary>
public static class IngressRoutes
{
    public const string Prefix = "/ingress/v1";
    public const string ApiKeyHeader = "X-Api-Key";

    public static void MapIngress(this WebApplication app)
    {
        var ingress = app.MapGroup(Prefix).WithTags("ingress");

        ingress.MapPost("/events", async (
            SourceReport report,
            [FromHeader(Name = ApiKeyHeader)] string? apiKey,
            IReportIntake intake,
            CancellationToken cancellation) =>
        {
            if (intake.FindSource(apiKey) is not { } source)
            {
                return Problem(StatusCodes.Status401Unauthorized, "Unknown source");
            }

            if (source.Format != SourceOptions.StandardFormat)
            {
                return WrongDoor(source);
            }

            return Answer(await intake.AcceptAsync(source, report, cancellation));
        })
            .WithName("reportEvent")
            .Produces<Receipt>(StatusCodes.Status202Accepted)
            .ProducesProblem(StatusCodes.Status400BadRequest)
            .ProducesProblem(StatusCodes.Status401Unauthorized)
            .ProducesProblem(StatusCodes.Status403Forbidden)
            .ProducesProblem(StatusCodes.Status409Conflict)
            .ProducesProblem(StatusCodes.Status503ServiceUnavailable);

        ingress.MapSourceAdapter<ScadaAlarm>("/scada/alarms")
            .WithName("reportScadaAlarm")
            .Produces<Receipt>(StatusCodes.Status202Accepted)
            .ProducesProblem(StatusCodes.Status400BadRequest)
            .ProducesProblem(StatusCodes.Status401Unauthorized)
            .ProducesProblem(StatusCodes.Status403Forbidden)
            .ProducesProblem(StatusCodes.Status409Conflict)
            .ProducesProblem(StatusCodes.Status503ServiceUnavailable);

        // Lets a source ask what happened to a report. "delivered" means the Backend confirmed it.
        // עברית: מאפשר למקור לשאול מה קרה לדיווח. "delivered" פירושו שה-Backend אישר אותו.
        ingress.MapGet("/receipts/{receiptId:guid}", async (
            Guid receiptId,
            [FromHeader(Name = ApiKeyHeader)] string? apiKey,
            IReportIntake intake,
            CancellationToken cancellation) =>
        {
            if (intake.FindSource(apiKey) is not { } source)
            {
                return Problem(StatusCodes.Status401Unauthorized, "Unknown source");
            }

            return await intake.FindReceiptAsync(source, receiptId, cancellation) is { } receipt
                ? Results.Ok(receipt)
                : Problem(StatusCodes.Status404NotFound, "Receipt was not found");
        })
            .WithName("getReceipt")
            .Produces<Receipt>()
            .ProducesProblem(StatusCodes.Status401Unauthorized)
            .ProducesProblem(StatusCodes.Status404NotFound);
    }

    /// <summary>
    /// The door of one source adapter: the source's own payload in, translated by the adapter, then the
    /// same intake and the same answers as the Agent's own report.
    /// עברית: הדלת של source adapter אחד: ה-payload של המקור עצמו פנימה, מתורגם על ידי ה-adapter,
    /// ואחר כך אותה קליטה ואותן תשובות כמו הדיווח של ה-Agent עצמו.
    /// </summary>
    public static RouteHandlerBuilder MapSourceAdapter<TPayload>(this RouteGroupBuilder ingress, string pattern) =>
        ingress.MapPost(pattern, async (
            TPayload payload,
            [FromHeader(Name = ApiKeyHeader)] string? apiKey,
            ISourceAdapter<TPayload> adapter,
            IReportIntake intake,
            CancellationToken cancellation) =>
        {
            if (intake.FindSource(apiKey) is not { } source)
            {
                return Problem(StatusCodes.Status401Unauthorized, "Unknown source");
            }

            if (source.Format != adapter.Format)
            {
                return WrongDoor(source);
            }

            var adapted = adapter.Adapt(payload);
            return adapted.Report is { } report
                ? Answer(await intake.AcceptAsync(source, report, cancellation))
                : Problem(StatusCodes.Status400BadRequest, adapted.Error ?? "The payload cannot become a report");
        });

    private static IResult Answer(IntakeResult result) => result.Outcome switch
    {
        IntakeOutcome.Accepted => Results.Accepted(value: result.Receipt),
        IntakeOutcome.Invalid => Problem(StatusCodes.Status400BadRequest, result.Error!),
        IntakeOutcome.Conflict => Problem(StatusCodes.Status409Conflict, result.Error!),
        _ => Problem(StatusCodes.Status503ServiceUnavailable, result.Error!),
    };

    private static IResult WrongDoor(SourceOptions source) =>
        Problem(StatusCodes.Status403Forbidden, $"This source sends the \"{source.Format}\" format and reports through its own address");

    private static IResult Problem(int status, string title) =>
        Results.Json(new { title, status }, statusCode: status, contentType: "application/problem+json");
}
