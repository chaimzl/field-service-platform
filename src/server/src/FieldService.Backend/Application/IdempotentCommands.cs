using System.Text.Json;
using FieldService.Backend.Persistence;
using FieldService.Domain;
using Microsoft.AspNetCore.Http.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;

namespace FieldService.Backend.Application;

/// <summary>
/// Makes a command safe to send twice. The technician app queues commands without reception and
/// sends each one with an idempotency key; when the answer is lost on the way, it sends the command
/// again. The first run stores its answer under the key, in the same transaction as the command
/// itself; a repeat gets the stored answer and the command does not run again.
/// The hub messages of the command leave only after that transaction is committed.
/// When the same key arrives twice at the same moment, one request is saved and the other
/// answers what the first one stored.
///
/// עברית: הופך פקודה לבטוחה לשליחה כפולה. אפליקציית הטכנאי צוברת פקודות בתור בלי קליטה ושולחת כל אחת
/// עם מפתח idempotency; כשהתשובה הולכת לאיבוד בדרך, היא שולחת את הפקודה שוב. ההרצה הראשונה שומרת את
/// התשובה שלה תחת המפתח, באותה טרנזקציה של הפקודה עצמה; חזרה מקבלת את התשובה השמורה והפקודה לא רצה שוב.
/// הודעות ה-hub של הפקודה יוצאות רק אחרי שהטרנזקציה הזו נסגרת (commit).
/// כשאותו מפתח מגיע פעמיים באותו רגע, בקשה אחת נשמרת והשנייה עונה את מה שהראשונה שמרה.
/// </summary>
public sealed class IdempotentCommands(
    BackendDbContext db,
    ICurrentUser currentUser,
    AfterCommit afterCommit,
    TimeProvider clock,
    IOptions<JsonOptions> json)
{
    public const string HeaderName = "Idempotency-Key";

    public async Task<T> RunAsync<T>(string? key, Func<Task<T>> command)
    {
        if (string.IsNullOrWhiteSpace(key))
        {
            return await command();
        }

        var userId = currentUser.Actor.UserId;
        if (await db.HandledCommands.FindAsync(userId, key) is { } handled)
        {
            return JsonSerializer.Deserialize<T>(handled.ResponseJson, json.Value.SerializerOptions)!;
        }

        await using var transaction = await db.Database.BeginTransactionAsync();
        T response;
        try
        {
            response = await command();
            db.HandledCommands.Add(new HandledCommand
            {
                UserId = userId,
                Key = key,
                ResponseJson = JsonSerializer.Serialize(response, json.Value.SerializerOptions),
                HandledAt = clock.GetUtcNow(),
            });
            await db.SaveChangesAsync();
            await transaction.CommitAsync();
        }
        catch (Exception failure) when (failure is ProblemException or DbUpdateException)
        {
            // The same key may have been sent twice at the same moment (two tabs with the same outbox).
            // Both requests ran the command; the database let one of them in, and this one lost: on the
            // event's version, on a rule that the winner's change now breaks, or on the key itself.
            // Losing to a request with the same key is not a failure, so this one answers what the winner stored.
            // עברית: ייתכן שאותו מפתח נשלח פעמיים באותו רגע (שתי לשוניות עם אותו תור יוצא).
            // שתי הבקשות הריצו את הפקודה; המסד הכניס אחת מהן, וזו הפסידה: על הגרסה (version) של האירוע,
            // על כלל שהשינוי של המנצחת שובר עכשיו, או על המפתח עצמו.
            // הפסד לבקשה עם אותו מפתח אינו כישלון, ולכן הבקשה הזו עונה את מה שהמנצחת שמרה.
            await transaction.RollbackAsync();
            db.ChangeTracker.Clear();
            afterCommit.Discard();

            var winner = await db.HandledCommands.AsNoTracking()
                .SingleOrDefaultAsync(stored => stored.UserId == userId && stored.Key == key);
            if (winner is null)
            {
                throw;
            }

            return JsonSerializer.Deserialize<T>(winner.ResponseJson, json.Value.SerializerOptions)!;
        }

        await afterCommit.CommittedAsync();
        return response;
    }
}
