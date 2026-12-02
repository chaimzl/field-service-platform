using System.Diagnostics.CodeAnalysis;
using FieldService.Backend.Persistence;
using FieldService.Domain;
using Microsoft.EntityFrameworkCore;

namespace FieldService.Backend.Application;

/// <summary>
/// Event ids as the users see them: "EV-1873". The database keeps the number.
/// עברית: מזהי אירועים כפי שהמשתמשים רואים אותם: "EV-1873". במסד נשמר המספר.
/// </summary>
public static class EventIds
{
    private const string Prefix = "EV-";

    public static string Format(int eventNumber) => Prefix + eventNumber;

    public static bool TryParse([NotNullWhen(true)] string? text, out int eventNumber)
    {
        eventNumber = 0;
        return text is not null
            && text.StartsWith(Prefix, StringComparison.OrdinalIgnoreCase)
            && int.TryParse(text.AsSpan(Prefix.Length), out eventNumber);
    }
}

/// <summary>
/// The users of the system, loaded once per request. Used to turn user ids into names
/// and to find who should be told about a change. The list is short (the staff of one corporation).
/// עברית: משתמשי המערכת, נטענים פעם אחת לכל בקשה. משמש להפיכת מזהי משתמשים לשמות
/// ולאיתור מי צריך לדעת על שינוי. הרשימה קצרה (הצוות של תאגיד אחד).
/// </summary>
public sealed class UserDirectory(BackendDbContext db)
{
    private Dictionary<int, User>? _users;

    public async Task<IReadOnlyDictionary<int, User>> AllAsync() =>
        _users ??= await db.Users.AsNoTracking().ToDictionaryAsync(user => user.Id);

    public async Task<User?> FindAsync(int? userId) =>
        userId is { } id ? (await AllAsync()).GetValueOrDefault(id) : null;

    public async Task<string> NameOfAsync(int userId) => (await FindAsync(userId))?.Name ?? "";

    public async Task<User> RequireTechnicianAsync(int userId)
    {
        var user = await FindAsync(userId);
        return user is { Role: UserRole.Technician } ? user : throw ProblemException.NotFound("Technician");
    }

    public async Task<int[]> DispatcherIdsAsync() =>
        [.. (await AllAsync()).Values.Where(user => user.Role == UserRole.Dispatcher).Select(user => user.Id)];
}

/// <summary>
/// The signed-in user of the current request.
/// עברית: המשתמש המחובר של הבקשה הנוכחית.
/// </summary>
public interface ICurrentUser
{
    Actor Actor { get; }
}
