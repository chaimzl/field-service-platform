using FieldService.Backend.Persistence;
using FieldService.Backend.Realtime;
using FieldService.Domain;
using FieldService.IngestContract;
using Microsoft.Data.SqlClient;
using Microsoft.EntityFrameworkCore;

namespace FieldService.Backend.Application;

/// <summary>
/// Turns a report that the Agent delivered into an event. One transaction stores the event, its
/// first history entry and a notification for every dispatcher; the dispatchers are told afterwards.
/// The Agent may deliver the same report again (it retries until it gets an answer), so a report
/// that is already stored is answered with the existing event and changes nothing.
///
/// עברית: הופך דיווח שה-Agent מסר לאירוע. טרנזקציה אחת שומרת את האירוע, את רשומת ההיסטוריה הראשונה שלו
/// והתראה לכל סדרן; לסדרנים מודיעים אחר כך.
/// ה-Agent עשוי למסור את אותו דיווח שוב (הוא מנסה עד שהוא מקבל תשובה), ולכן דיווח שכבר שמור
/// נענה עם האירוע הקיים ולא משנה דבר.
/// </summary>
public sealed class IncomingEvents(
    BackendDbContext db,
    UserDirectory users,
    Notifier notifier,
    RealtimePublisher realtime,
    TimeProvider clock)
{
    /// <summary>
    /// SQL Server error numbers for "duplicate key in a unique index".
    /// עברית: מספרי השגיאה של SQL Server עבור "מפתח כפול באינדקס ייחודי".
    /// </summary>
    private static readonly int[] DuplicateKeyErrors = [2601, 2627];

    public async Task<IncomingEventResult> RegisterAsync(IncomingEventV1 report)
    {
        if (await FindExistingAsync(report) is { } existingId)
        {
            return new IncomingEventResult(EventIds.Format(existingId), Duplicate: true);
        }

        await using var transaction = await db.Database.BeginTransactionAsync();
        var received = FieldEvent.Receive(
            report.Title.Trim(),
            report.Description?.Trim() ?? "",
            new EventLocation(report.Location.Address.Trim(), report.Location.Latitude, report.Location.Longitude),
            new EventSource(report.SourceId, report.SourceName, report.AgentName, report.ExternalEventId),
            report.Fields.Select(field => new EventField
            {
                Label = field.Label,
                Value = field.Value,
                Abnormal = field.Abnormal,
                DispatcherOnly = field.DispatcherOnly,
            }),
            clock.GetUtcNow());

        db.Events.Add(received);
        try
        {
            await db.SaveChangesAsync();
        }
        catch (DbUpdateException exception) when (IsDuplicateKey(exception))
        {
            // Two deliveries of the same report raced; the unique index let one in.
            // עברית: שתי מסירות של אותו דיווח התחרו; האינדקס הייחודי הכניס רק אחת.
            db.ChangeTracker.Clear();
            if (await FindExistingAsync(report) is not { } winnerId)
            {
                throw;
            }

            return new IncomingEventResult(EventIds.Format(winnerId), Duplicate: true);
        }

        // The notifications need the event's number, which the database assigns on the first save.
        // Both saves are inside one transaction: an event is never stored without its notifications.
        // עברית: ההתראות צריכות את מספר האירוע, שהמסד מקצה בשמירה הראשונה.
        // שתי השמירות נמצאות בטרנזקציה אחת: אירוע לעולם לא נשמר בלי ההתראות שלו.
        notifier.Add(await users.DispatcherIdsAsync(), NotificationTexts.EventCreated(received));
        await db.SaveChangesAsync();
        await transaction.CommitAsync();

        await realtime.EventCreatedAsync(received.Id);
        await notifier.AnnounceAsync();
        return new IncomingEventResult(EventIds.Format(received.Id), Duplicate: false);
    }

    private Task<int?> FindExistingAsync(IncomingEventV1 report) =>
        db.Events
            .Where(e => e.Source.SourceId == report.SourceId && e.Source.ExternalId == report.ExternalEventId)
            .Select(e => (int?)e.Id)
            .FirstOrDefaultAsync();

    private static bool IsDuplicateKey(DbUpdateException exception) =>
        exception.InnerException is SqlException sql && DuplicateKeyErrors.Contains(sql.Number);
}
