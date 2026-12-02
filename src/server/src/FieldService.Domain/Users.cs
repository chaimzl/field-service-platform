namespace FieldService.Domain;

public enum UserRole
{
    Dispatcher,
    Technician,
}

/// <summary>
/// The user who gives a command: enough for the domain to decide whether the command is allowed.
/// עברית: המשתמש שנותן פקודה (command): מספיק כדי שהדומיין יחליט אם הפקודה מותרת.
/// </summary>
public sealed record Actor(int UserId, UserRole Role)
{
    public bool IsDispatcher => Role == UserRole.Dispatcher;
}

/// <summary>
/// A dispatcher or a technician who can sign in.
/// עברית: סדרן או טכנאי שיכול להיכנס למערכת.
/// </summary>
public sealed class User
{
    private User() { }

    public User(string userName, string name, UserRole role)
    {
        UserName = userName;
        Name = name;
        Role = role;
    }

    public int Id { get; private set; }
    public string UserName { get; private set; } = "";
    public string Name { get; private set; } = "";
    public UserRole Role { get; private set; }
    public string PasswordHash { get; private set; } = "";

    /// <summary>
    /// When the user's last real-time connection closed. Null while never connected.
    /// עברית: מתי נסגר החיבור (connection) האחרון של המשתמש. null כל עוד לא התחבר מעולם.
    /// </summary>
    public DateTimeOffset? LastSeenAt { get; private set; }

    public Actor AsActor() => new(Id, Role);

    public void SetPasswordHash(string hash) => PasswordHash = hash;

    public void MarkSeen(DateTimeOffset now) => LastSeenAt = now;
}
