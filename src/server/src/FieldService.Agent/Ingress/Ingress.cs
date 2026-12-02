using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using FieldService.Agent.Outbox;
using FieldService.IngestContract;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;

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
///
/// עברית: מקור (source) שרשאי לדווח ל-Agent הזה. לכל מקור מפתח משלו, כך שאפשר להחליף או לכבות אחד
/// בלי לגעת באחרים. כאן הרשימה היא הגדרות; בייצור המפתחות שייכים למאגר סודות ונשמר רק ה-hash שלהם.
/// </summary>
public sealed class SourceOptions
{
    public string Id { get; set; } = "";
    public string Name { get; set; } = "";
    public string ApiKey { get; set; } = "";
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

/// <summary>
/// The door through which sources report. The order matters:
/// identify the source, check the report, store it, and only then answer `202 Accepted`.
/// `202` means "the Agent took responsibility for delivering this", not "an event exists".
/// If the report cannot be stored the source gets an error and should send it again with the same id.
///
/// עברית: הדלת שדרכה מקורות מדווחים. הסדר חשוב:
/// מזהים את המקור, בודקים את הדיווח, שומרים אותו, ורק אז עונים 202 Accepted.
/// 202 פירושו "ה-Agent לקח אחריות למסור את זה", לא "קיים אירוע".
/// אם אי אפשר לשמור את הדיווח, המקור מקבל שגיאה ועליו לשלוח אותו שוב עם אותו מזהה.
/// </summary>
public static class IngressRoutes
{
    public const string ApiKeyHeader = "X-Api-Key";

    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);

    public static void MapIngress(this WebApplication app)
    {
        var ingress = app.MapGroup("/ingress/v1");

        ingress.MapPost("/events", async (
            SourceReport report,
            [FromHeader(Name = ApiKeyHeader)] string? apiKey,
            IOptions<AgentOptions> agent,
            AgentDbContext db,
            TimeProvider clock) =>
        {
            if (FindSource(agent.Value, apiKey) is not { } source)
            {
                return Problem(StatusCodes.Status401Unauthorized, "Unknown source");
            }

            if (Validate(report) is { } invalid)
            {
                return Problem(StatusCodes.Status400BadRequest, invalid);
            }

            var now = clock.GetUtcNow();
            var message = ToMessage(report, source, agent.Value.Name, now);
            var hash = HashOf(report);

            var existing = await db.Outbox.AsNoTracking()
                .FirstOrDefaultAsync(stored => stored.SourceId == source.Id && stored.ExternalEventId == message.ExternalEventId);
            if (existing is not null)
            {
                // The same report again gets the same receipt. The same id with other content is a mistake of the source.
                // עברית: אותו דיווח שוב מקבל את אותה קבלה. אותו מזהה עם תוכן אחר הוא טעות של המקור.
                return existing.PayloadHash == hash
                    ? Results.Accepted(value: ToReceipt(existing))
                    : Problem(StatusCodes.Status409Conflict, "This externalEventId was already reported with different content");
            }

            var stored = new OutboxMessage
            {
                Id = message.MessageId,
                SourceId = source.Id,
                ExternalEventId = message.ExternalEventId,
                Payload = JsonSerializer.Serialize(message, Json),
                PayloadHash = hash,
                ReceivedAt = now,
                Status = OutboxStatus.Pending,
                NextAttemptAt = now,
            };
            db.Outbox.Add(stored);
            try
            {
                await db.SaveChangesAsync();
            }
            catch (DbUpdateException)
            {
                // Two copies of one report arrived together and the other was stored first (the unique index).
                // The source sends again and gets the receipt of the stored one.
                // עברית: שני עותקים של דיווח אחד הגיעו יחד והשני נשמר קודם (האינדקס הייחודי).
                // המקור שולח שוב ומקבל את הקבלה של זה שנשמר.
                return Problem(StatusCodes.Status503ServiceUnavailable, "The report could not be stored now; send it again");
            }

            return Results.Accepted(value: ToReceipt(stored));
        });

        // Lets a source ask what happened to a report. "delivered" means the Backend confirmed it.
        // עברית: מאפשר למקור לשאול מה קרה לדיווח. "delivered" פירושו שה-Backend אישר אותו.
        ingress.MapGet("/receipts/{receiptId:guid}", async (
            Guid receiptId,
            [FromHeader(Name = ApiKeyHeader)] string? apiKey,
            IOptions<AgentOptions> agent,
            AgentDbContext db) =>
        {
            if (FindSource(agent.Value, apiKey) is not { } source)
            {
                return Problem(StatusCodes.Status401Unauthorized, "Unknown source");
            }

            var stored = await db.Outbox.AsNoTracking().FirstOrDefaultAsync(message => message.Id == receiptId && message.SourceId == source.Id);
            return stored is null ? Problem(StatusCodes.Status404NotFound, "Receipt was not found") : Results.Ok(ToReceipt(stored));
        });
    }

    private static SourceOptions? FindSource(AgentOptions agent, string? apiKey)
    {
        if (string.IsNullOrEmpty(apiKey))
        {
            return null;
        }

        var given = Encoding.UTF8.GetBytes(apiKey);
        return agent.Sources.FirstOrDefault(source =>
            source.ApiKey.Length > 0 && CryptographicOperations.FixedTimeEquals(given, Encoding.UTF8.GetBytes(source.ApiKey)));
    }

    private static string? Validate(SourceReport report)
    {
        if (string.IsNullOrWhiteSpace(report.ExternalEventId) || report.ExternalEventId.Length > 100)
        {
            return "externalEventId is required (up to 100 characters)";
        }

        if (string.IsNullOrWhiteSpace(report.Title) || report.Title.Length > 200)
        {
            return "title is required (up to 200 characters)";
        }

        if (string.IsNullOrWhiteSpace(report.Location?.Address) || report.Location.Address.Length > 200)
        {
            return "location.address is required (up to 200 characters)";
        }

        var fields = report.Fields ?? [];
        return fields.Any(field => string.IsNullOrWhiteSpace(field.Label) || field.Value is null)
            ? "every field needs a label and a value"
            : null;
    }

    /// <summary>
    /// Turns the source's report into the one format the Backend accepts.
    /// A source with a different payload gets its own adapter that ends in this same message.
    /// עברית: הופך את הדיווח של המקור לפורמט האחד שה-Backend מקבל.
    /// מקור עם payload שונה מקבל adapter משלו שמסתיים באותה הודעה.
    /// </summary>
    private static IncomingEventV1 ToMessage(SourceReport report, SourceOptions source, string agentName, DateTimeOffset now) =>
        new(
            MessageId: Guid.NewGuid(),
            SourceId: source.Id,
            SourceName: source.Name,
            AgentName: agentName,
            ExternalEventId: report.ExternalEventId!.Trim(),
            OccurredAt: report.OccurredAt ?? now,
            ReceivedAt: now,
            Title: report.Title!.Trim(),
            Description: report.Description?.Trim() ?? "",
            Location: new IncomingLocation(report.Location!.Address!.Trim(), report.Location.Latitude, report.Location.Longitude),
            Fields: [.. (report.Fields ?? []).Select(field => new IncomingField(field.Label!.Trim(), field.Value!, field.Abnormal, field.DispatcherOnly))]);

    /// <summary>
    /// The hash covers what the source said, not the ids and times the Agent added.
    /// עברית: ה-hash מכסה את מה שהמקור אמר, לא את המזהים והזמנים שה-Agent הוסיף.
    /// </summary>
    private static string HashOf(SourceReport report) =>
        Convert.ToHexString(SHA256.HashData(JsonSerializer.SerializeToUtf8Bytes(report, Json)));

    private static Receipt ToReceipt(OutboxMessage message) =>
        new(message.Id, message.Status.ToString().ToLowerInvariant(), message.EventId);

    private static IResult Problem(int status, string title) =>
        Results.Json(new { title, status }, statusCode: status, contentType: "application/problem+json");
}
