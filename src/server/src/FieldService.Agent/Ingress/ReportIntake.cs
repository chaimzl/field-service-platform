using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using FieldService.Agent.Backend;
using FieldService.Agent.Outbox;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;

namespace FieldService.Agent.Ingress;

/// <summary>
/// The Agent's intake of reports, apart from HTTP: who the source is, whether the report is valid,
/// storing it in the outbox once, and its receipt. Every door of the ingress ends here, the Agent's
/// own report and every source adapter alike, so the rules are written once.
///
/// עברית: הקליטה (intake) של דיווחים ב-Agent, בנפרד מ-HTTP: מי המקור, האם הדיווח תקין,
/// שמירתו ב-outbox פעם אחת, והקבלה שלו. כל דלת של ה-ingress מסתיימת כאן, הדיווח של ה-Agent עצמו
/// וכל source adapter באותה מידה, כך שהכללים כתובים פעם אחת.
/// </summary>
public interface IReportIntake
{
    /// <summary>
    /// The source that owns this key, or null. The comparison takes the same time for every key.
    /// עברית: המקור שהמפתח הזה שלו, או null. ההשוואה לוקחת אותו זמן לכל מפתח.
    /// </summary>
    SourceOptions? FindSource(string? apiKey);

    Task<IntakeResult> AcceptAsync(SourceOptions source, SourceReport report, CancellationToken cancellation);

    /// <summary>
    /// The receipt of a report of this source. A report of another source is not found.
    /// עברית: הקבלה של דיווח של המקור הזה. דיווח של מקור אחר לא נמצא.
    /// </summary>
    Task<Receipt?> FindReceiptAsync(SourceOptions source, Guid receiptId, CancellationToken cancellation);
}

/// <summary>
/// The order matters: check the report, store it, and only then answer "accepted".
/// "Accepted" means the Agent took responsibility for delivering it, not that an event exists.
/// עברית: הסדר חשוב: בודקים את הדיווח, שומרים אותו, ורק אז עונים "התקבל".
/// "התקבל" פירושו שה-Agent לקח אחריות למסור אותו, לא שקיים אירוע.
/// </summary>
public sealed class ReportIntake(IOptions<AgentOptions> agent, AgentDbContext db, TimeProvider clock) : IReportIntake
{
    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);

    public SourceOptions? FindSource(string? apiKey)
    {
        if (string.IsNullOrEmpty(apiKey))
        {
            return null;
        }

        var given = Encoding.UTF8.GetBytes(apiKey);
        return agent.Value.Sources.FirstOrDefault(source =>
            source.ApiKey.Length > 0 && CryptographicOperations.FixedTimeEquals(given, Encoding.UTF8.GetBytes(source.ApiKey)));
    }

    public async Task<IntakeResult> AcceptAsync(SourceOptions source, SourceReport report, CancellationToken cancellation)
    {
        if (Validate(report) is { } invalid)
        {
            return IntakeResult.Invalid(invalid);
        }

        var now = clock.GetUtcNow();
        var message = ToMessage(report, source, agent.Value.Name, now);
        var hash = HashOf(report);

        var existing = await db.Outbox.AsNoTracking()
            .FirstOrDefaultAsync(stored => stored.SourceId == source.Id && stored.ExternalEventId == message.ExternalEventId, cancellation);
        if (existing is not null)
        {
            // The same report again gets the same receipt. The same id with other content is a mistake of the source.
            // עברית: אותו דיווח שוב מקבל את אותה קבלה. אותו מזהה עם תוכן אחר הוא טעות של המקור.
            return existing.PayloadHash == hash
                ? IntakeResult.Accepted(ToReceipt(existing))
                : new IntakeResult(IntakeOutcome.Conflict, Error: "This externalEventId was already reported with different content");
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
            await db.SaveChangesAsync(cancellation);
        }
        catch (DbUpdateException)
        {
            // Two copies of one report arrived together and the other was stored first (the unique index).
            // The source sends again and gets the receipt of the stored one.
            // עברית: שני עותקים של דיווח אחד הגיעו יחד והשני נשמר קודם (האינדקס הייחודי).
            // המקור שולח שוב ומקבל את הקבלה של זה שנשמר.
            return new IntakeResult(IntakeOutcome.Unavailable, Error: "The report could not be stored now; send it again");
        }

        return IntakeResult.Accepted(ToReceipt(stored));
    }

    public async Task<Receipt?> FindReceiptAsync(SourceOptions source, Guid receiptId, CancellationToken cancellation)
    {
        var stored = await db.Outbox.AsNoTracking()
            .FirstOrDefaultAsync(message => message.Id == receiptId && message.SourceId == source.Id, cancellation);
        return stored is null ? null : ToReceipt(stored);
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
    /// Turns the report into the one message the Backend accepts: `IncomingEventV1`, a type of the
    /// client generated from the Backend's document.
    /// עברית: הופך את הדיווח להודעה האחת שה-Backend מקבל: IncomingEventV1, טיפוס של הלקוח
    /// שנוצר מהמסמך של ה-Backend.
    /// </summary>
    private static IncomingEventV1 ToMessage(SourceReport report, SourceOptions source, string agentName, DateTimeOffset now) =>
        new()
        {
            MessageId = Guid.NewGuid(),
            SourceId = source.Id,
            SourceName = source.Name,
            AgentName = agentName,
            ExternalEventId = report.ExternalEventId!.Trim(),
            OccurredAt = report.OccurredAt ?? now,
            ReceivedAt = now,
            Title = report.Title!.Trim(),
            Description = report.Description?.Trim() ?? "",
            Location = new IncomingLocation
            {
                Address = report.Location!.Address!.Trim(),
                Latitude = report.Location.Latitude,
                Longitude = report.Location.Longitude,
            },
            Fields = [.. (report.Fields ?? []).Select(field => new IncomingField
            {
                Label = field.Label!.Trim(),
                Value = field.Value!,
                Abnormal = field.Abnormal,
                DispatcherOnly = field.DispatcherOnly,
            })],
        };

    /// <summary>
    /// The hash covers what the source said, not the ids and times the Agent added.
    /// עברית: ה-hash מכסה את מה שהמקור אמר, לא את המזהים והזמנים שה-Agent הוסיף.
    /// </summary>
    private static string HashOf(SourceReport report) =>
        Convert.ToHexString(SHA256.HashData(JsonSerializer.SerializeToUtf8Bytes(report, Json)));

    private static Receipt ToReceipt(OutboxMessage message) =>
        new(message.Id, message.Status.ToString().ToLowerInvariant(), message.EventId);
}
