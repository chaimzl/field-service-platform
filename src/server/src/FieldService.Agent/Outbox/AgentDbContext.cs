using Microsoft.Data.SqlClient;
using Microsoft.EntityFrameworkCore;

namespace FieldService.Agent.Outbox;

public enum OutboxStatus
{
    Pending,
    Delivered,

    /// <summary>
    /// The Backend refused the report itself; sending it again will not help. Kept for a person to look at.
    /// עברית: ה-Backend סירב לדיווח עצמו; שליחה חוזרת לא תעזור. נשמר כדי שאדם יבדוק אותו.
    /// </summary>
    Blocked,
}

/// <summary>
/// One report that the Agent accepted from a source and owes to the Backend.
/// The row is both the receipt given to the source and the delivery task (an outbox):
/// it is written before the Agent answers the source, and it is never deleted for failing.
///
/// עברית: דיווח אחד שה-Agent קיבל ממקור (source) וחייב ל-Backend.
/// השורה היא גם הקבלה שניתנה למקור וגם משימת המסירה (outbox):
/// היא נכתבת לפני שה-Agent עונה למקור, והיא לעולם לא נמחקת בגלל כישלון.
/// </summary>
public sealed class OutboxMessage
{
    /// <summary>
    /// Also the `MessageId` sent to the Backend and the receipt id returned to the source.
    /// עברית: משמש גם כ-MessageId שנשלח ל-Backend וכמזהה הקבלה שמוחזר למקור.
    /// </summary>
    public Guid Id { get; set; }

    public string SourceId { get; set; } = "";
    public string ExternalEventId { get; set; } = "";

    /// <summary>
    /// The `IncomingEventV1` message as JSON, exactly as it will be sent.
    /// עברית: הודעת ה-IncomingEventV1 כ-JSON, בדיוק כפי שתישלח.
    /// </summary>
    public string Payload { get; set; } = "";

    /// <summary>
    /// Hash of what the source reported, to tell a repeated report from a different one with the same id.
    /// עברית: hash של מה שהמקור דיווח, כדי להבחין בין דיווח חוזר לבין דיווח שונה עם אותו מזהה.
    /// </summary>
    public string PayloadHash { get; set; } = "";

    public DateTimeOffset ReceivedAt { get; set; }
    public OutboxStatus Status { get; set; }
    public int Attempts { get; set; }
    public DateTimeOffset NextAttemptAt { get; set; }
    public DateTimeOffset? DeliveredAt { get; set; }

    /// <summary>
    /// The event the Backend created for this report.
    /// עברית: האירוע שה-Backend יצר עבור הדיווח הזה.
    /// </summary>
    public string? EventId { get; set; }

    public string? LastError { get; set; }
}

/// <summary>
/// The Agent's own database. It holds only the outbox; the Agent never reads the Backend's tables.
/// עברית: מסד הנתונים של ה-Agent עצמו. יש בו רק את ה-outbox; ה-Agent לעולם לא קורא את הטבלאות של ה-Backend.
/// </summary>
public sealed class AgentDbContext(DbContextOptions<AgentDbContext> options) : DbContext(options)
{
    public DbSet<OutboxMessage> Outbox => Set<OutboxMessage>();

    protected override void OnModelCreating(ModelBuilder model)
    {
        model.Entity<OutboxMessage>(message =>
        {
            message.ToTable("OutboxMessages");
            message.Property(m => m.SourceId).HasMaxLength(100);
            message.Property(m => m.ExternalEventId).HasMaxLength(100);
            message.Property(m => m.PayloadHash).HasMaxLength(64);
            message.Property(m => m.Status).HasConversion<string>().HasMaxLength(20);
            message.Property(m => m.EventId).HasMaxLength(20);
            message.Property(m => m.LastError).HasMaxLength(500);

            // A source may send the same report again; it is stored once.
            // עברית: מקור עשוי לשלוח את אותו דיווח שוב; הוא נשמר פעם אחת.
            message.HasIndex(m => new { m.SourceId, m.ExternalEventId }).IsUnique();
            message.HasIndex(m => new { m.Status, m.NextAttemptAt });
        });
    }

    /// <summary>
    /// The same choice as in the Backend: `ConnectionStrings:Agent` when set, otherwise a LocalDB file
    /// inside the repository. The two services share only the ingest contract, so this is repeated here.
    /// עברית: אותה בחירה כמו ב-Backend: ConnectionStrings:Agent כשמוגדר, אחרת קובץ LocalDB בתוך ה-repository.
    /// שני השירותים חולקים רק את חוזה הקליטה, ולכן זה חוזר כאן.
    /// </summary>
    public static string ConnectionString(IConfiguration configuration, string contentRoot)
    {
        var configured = configuration.GetConnectionString("Agent");
        if (!string.IsNullOrWhiteSpace(configured))
        {
            return configured;
        }

        var file = Path.GetFullPath(configuration["Database:File"] ?? "../../.data/agent.mdf", contentRoot);
        Directory.CreateDirectory(Path.GetDirectoryName(file)!);

        return new SqlConnectionStringBuilder
        {
            DataSource = @"(localdb)\MSSQLLocalDB",
            AttachDBFilename = file,
            InitialCatalog = configuration["Database:Name"] ?? "FieldService_Agent",
            IntegratedSecurity = true,
        }.ConnectionString;
    }
}
