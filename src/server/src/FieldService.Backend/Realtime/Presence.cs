namespace FieldService.Backend.Realtime;

/// <summary>
/// Who has an open real-time connection right now. A user may have several (tabs, devices);
/// they are connected as long as one is open.
/// The state is in memory, which is right for one Backend process. Several processes would need a
/// shared store with a time-to-live (and a SignalR backplane); that is documented, not built.
///
/// עברית: למי יש עכשיו חיבור (connection) פתוח בזמן אמת. למשתמש יכולים להיות כמה (לשוניות, מכשירים);
/// הוא מחובר כל עוד אחד מהם פתוח.
/// המצב נשמר בזיכרון, וזה נכון לתהליך Backend יחיד. כמה תהליכים יצטרכו אחסון משותף עם תוקף
/// (ו-SignalR backplane); זה מתועד ולא בנוי.
/// </summary>
public sealed class Presence
{
    private readonly Dictionary<int, int> _connectionsByUser = [];
    private readonly Lock _lock = new();

    public bool IsConnected(int userId)
    {
        lock (_lock)
        {
            return _connectionsByUser.ContainsKey(userId);
        }
    }

    /// <summary>
    /// Records a new connection. Returns true when it is the user's first one.
    /// עברית: רושם חיבור חדש. מחזיר true כשזה החיבור הראשון של המשתמש.
    /// </summary>
    public bool Connected(int userId)
    {
        lock (_lock)
        {
            var count = _connectionsByUser.GetValueOrDefault(userId);
            _connectionsByUser[userId] = count + 1;
            return count == 0;
        }
    }

    /// <summary>
    /// Records a closed connection. Returns true when it was the user's last one.
    /// עברית: רושם חיבור שנסגר. מחזיר true כשזה היה החיבור האחרון של המשתמש.
    /// </summary>
    public bool Disconnected(int userId)
    {
        lock (_lock)
        {
            var count = _connectionsByUser.GetValueOrDefault(userId);
            if (count <= 1)
            {
                _connectionsByUser.Remove(userId);
                return count == 1;
            }

            _connectionsByUser[userId] = count - 1;
            return false;
        }
    }
}
