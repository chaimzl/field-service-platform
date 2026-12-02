using System.Text.Json;
using FieldService.Backend.Persistence;
using Microsoft.AspNetCore.Http.Json;
using Microsoft.Extensions.Options;

namespace FieldService.Backend.Application;

/// <summary>
/// Makes a command safe to send twice. The technician app queues commands without reception and
/// sends each one with an idempotency key; when the answer is lost on the way, it sends the command
/// again. The first run stores its answer under the key, in the same transaction as the command
/// itself; a repeat gets the stored answer and the command does not run again.
/// The hub messages of the command leave only after that transaction is committed.
///
/// עברית: הופך פקודה לבטוחה לשליחה כפולה. אפליקציית הטכנאי צוברת פקודות בתור בלי קליטה ושולחת כל אחת
/// עם מפתח idempotency; כשהתשובה הולכת לאיבוד בדרך, היא שולחת את הפקודה שוב. ההרצה הראשונה שומרת את
/// התשובה שלה תחת המפתח, באותה טרנזקציה של הפקודה עצמה; חזרה מקבלת את התשובה השמורה והפקודה לא רצה שוב.
/// הודעות ה-hub של הפקודה יוצאות רק אחרי שהטרנזקציה הזו נסגרת (commit).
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
        var response = await command();
        db.HandledCommands.Add(new HandledCommand
        {
            UserId = userId,
            Key = key,
            ResponseJson = JsonSerializer.Serialize(response, json.Value.SerializerOptions),
            HandledAt = clock.GetUtcNow(),
        });
        await db.SaveChangesAsync();
        await transaction.CommitAsync();
        await afterCommit.CommittedAsync();
        return response;
    }
}
