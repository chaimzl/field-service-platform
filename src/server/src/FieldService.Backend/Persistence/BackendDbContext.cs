using FieldService.Domain;
using Microsoft.EntityFrameworkCore;

namespace FieldService.Backend.Persistence;

/// <summary>
/// The Backend's database. The Agent has its own; the two share no table.
/// עברית: מסד הנתונים של ה-Backend. ל-Agent יש מסד משלו; אין להם טבלה משותפת.
/// </summary>
public sealed class BackendDbContext(DbContextOptions<BackendDbContext> options) : DbContext(options)
{
    /// <summary>
    /// Event numbers continue the numbering of the design ("EV-1851", "EV-1852" ...).
    /// עברית: מספרי האירועים ממשיכים את המספור שבעיצוב.
    /// </summary>
    private const int FirstEventNumber = 1851;

    public DbSet<User> Users => Set<User>();
    public DbSet<FieldEvent> Events => Set<FieldEvent>();
    public DbSet<AssignmentRequest> AssignmentRequests => Set<AssignmentRequest>();
    public DbSet<Notification> Notifications => Set<Notification>();
    public DbSet<PushSubscription> PushSubscriptions => Set<PushSubscription>();
    public DbSet<UnreadCounter> UnreadCounters => Set<UnreadCounter>();
    public DbSet<HandledCommand> HandledCommands => Set<HandledCommand>();

    protected override void ConfigureConventions(ModelConfigurationBuilder configuration)
    {
        // Enums are stored by name, so the tables can be read without the code.
        // עברית: ערכי enum נשמרים לפי שמם, כדי שאפשר יהיה לקרוא את הטבלאות בלי הקוד.
        configuration.Properties<EventStatus>().HaveConversion<string>().HaveMaxLength(20);
        configuration.Properties<UserRole>().HaveConversion<string>().HaveMaxLength(20);
        configuration.Properties<AssignmentRequestStatus>().HaveConversion<string>().HaveMaxLength(20);
        configuration.Properties<NotificationKind>().HaveConversion<string>().HaveMaxLength(40);
    }

    protected override void OnModelCreating(ModelBuilder model)
    {
        model.Entity<User>(user =>
        {
            user.Property(u => u.UserName).HasMaxLength(50);
            user.Property(u => u.Name).HasMaxLength(100);
            user.HasIndex(u => u.UserName).IsUnique();
        });

        model.Entity<FieldEvent>(fieldEvent =>
        {
            fieldEvent.ToTable("Events");
            fieldEvent.Property(e => e.Id).UseIdentityColumn(FirstEventNumber);
            fieldEvent.Property(e => e.Title).HasMaxLength(200);

            // The database refuses an update that was based on an older version of the row.
            // This closes the gap between reading an event and saving it, when two requests race.
            // עברית: המסד מסרב לעדכון שהתבסס על גרסה (version) ישנה של השורה.
            // זה סוגר את הפער בין קריאת האירוע לשמירתו, כששתי בקשות מתחרות.
            fieldEvent.Property(e => e.Version).IsConcurrencyToken();

            fieldEvent.OwnsOne(e => e.Location, location => location.Property(l => l.Address).HasMaxLength(200));
            fieldEvent.Navigation(e => e.Location).IsRequired();

            fieldEvent.OwnsOne(e => e.Source, source =>
            {
                source.Property(s => s.SourceId).HasMaxLength(100);
                source.Property(s => s.Name).HasMaxLength(100);
                source.Property(s => s.AgentName).HasMaxLength(100);
                source.Property(s => s.ExternalId).HasMaxLength(100);

                // The same report from the same source becomes one event, whatever the retries.
                // עברית: אותו דיווח מאותו מקור (source) הופך לאירוע אחד, לא משנה כמה ניסיונות חוזרים היו.
                source.HasIndex(s => new { s.SourceId, s.ExternalId }).IsUnique();
            });
            fieldEvent.Navigation(e => e.Source).IsRequired();

            fieldEvent.OwnsMany(e => e.Fields, fields => fields.ToJson());

            fieldEvent.HasMany(e => e.History).WithOne().HasForeignKey(change => change.EventId);
            fieldEvent.HasMany(e => e.Messages).WithOne().HasForeignKey(message => message.EventId);
            fieldEvent.HasOne<User>().WithMany().HasForeignKey(e => e.AssigneeId).OnDelete(DeleteBehavior.Restrict);

            fieldEvent.HasIndex(e => new { e.Status, e.CreatedAt });
            fieldEvent.HasIndex(e => e.AssigneeId);
        });

        model.Entity<StatusChange>(change =>
        {
            change.ToTable("StatusChanges");
            change.Property(c => c.Note).HasMaxLength(FieldEvent.MaxNoteLength);
        });

        model.Entity<Message>(message =>
        {
            message.ToTable("Messages");
            message.Property(m => m.Text).HasMaxLength(FieldEvent.MaxMessageLength);
        });

        model.Entity<AssignmentRequest>(request =>
        {
            request.Property(r => r.Note).HasMaxLength(AssignmentRequest.MaxNoteLength);
            request.HasOne<FieldEvent>().WithMany().HasForeignKey(r => r.EventId);
            request.HasOne<User>().WithMany().HasForeignKey(r => r.TechnicianId).OnDelete(DeleteBehavior.Restrict);
            request.HasIndex(r => new { r.EventId, r.Status });
        });

        model.Entity<Notification>(notification =>
        {
            notification.Property(n => n.Title).HasMaxLength(300);
            notification.Property(n => n.Body).HasMaxLength(FieldEvent.MaxMessageLength);
            notification.HasOne<User>().WithMany().HasForeignKey(n => n.UserId);
            notification.HasIndex(n => new { n.UserId, n.CreatedAt });

            // The delivery worker asks only for rows that still wait for Web Push.
            // עברית: ה-worker של המסירה שואל רק על שורות שעדיין מחכות להתראת Push.
            notification.HasIndex(n => n.PushDueAt).HasFilter("[PushDueAt] IS NOT NULL");
        });

        model.Entity<PushSubscription>(subscription =>
        {
            subscription.Property(s => s.Endpoint).HasMaxLength(500);
            subscription.Property(s => s.DeviceName).HasMaxLength(100);
            subscription.HasOne<User>().WithMany().HasForeignKey(s => s.UserId);
            subscription.HasIndex(s => s.Endpoint).IsUnique();
        });

        model.Entity<UnreadCounter>(counter =>
        {
            counter.HasKey(c => new { c.EventId, c.UserId });
            counter.HasOne<FieldEvent>().WithMany().HasForeignKey(c => c.EventId);
        });

        model.Entity<HandledCommand>(handled =>
        {
            handled.HasKey(h => new { h.UserId, h.Key });
            handled.Property(h => h.Key).HasMaxLength(100);
        });
    }
}
