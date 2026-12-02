using FieldService.Domain;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;

namespace FieldService.Backend.Persistence;

/// <summary>
/// Demo data for an empty database: the users and the events that the design shows.
/// Every event is brought to its status through the real commands of the domain, with times in
/// the past, so its history is exactly what the system itself would have written.
///
/// עברית: נתוני הדגמה למסד ריק: המשתמשים והאירועים שמופיעים בעיצוב.
/// כל אירוע מובא לסטטוס שלו דרך הפקודות האמיתיות של הדומיין, עם זמנים בעבר,
/// כך שההיסטוריה שלו היא בדיוק מה שהמערכת עצמה הייתה כותבת.
/// </summary>
public static class DemoSeed
{
    private sealed record Source(string Id, string Name, string AgentName);

    private static readonly Source Pressure = new("pressure-sensors-acme", "חיישני לחץ ACME", "מוקד-צפון");
    private static readonly Source CallCenter = new("call-center-106", "מוקד 106", "מוקד-צפון");
    private static readonly Source Scada = new("scada-pumps", "SCADA תחנות שאיבה", "תחנות-שאיבה");
    private static readonly Source Meters = new("meter-reading", "קריאת מונים מרחוק", "מוקד-צפון");
    private static readonly Source Manual = new("field-reports", "דיווח ידני", "מוקד-צפון");

    public static async Task RunAsync(BackendDbContext db, IPasswordHasher<User> passwords, string password, DateTimeOffset now)
    {
        if (await db.Users.AnyAsync())
        {
            return;
        }

        var users = await AddUsersAsync(db, passwords, password);
        Actor As(string userName) => users[userName].AsActor();
        int IdOf(string userName) => users[userName].Id;
        DateTimeOffset Ago(double minutes) => now.AddMinutes(-minutes);

        async Task<FieldEvent> ReceiveAsync(double minutesAgo, string title, string description, string address, double latitude, double longitude, Source source, string externalId, params EventField[] fields)
        {
            var received = FieldEvent.Receive(
                title,
                description,
                new EventLocation(address, latitude, longitude),
                new EventSource(source.Id, source.Name, source.AgentName, externalId),
                fields,
                Ago(minutesAgo));
            db.Events.Add(received);

            // Saved one by one, so the event numbers follow this order.
            // עברית: נשמרים אחד אחד, כדי שמספרי האירועים יהיו לפי הסדר הזה.
            await db.SaveChangesAsync();
            return received;
        }

        void Assign(FieldEvent fieldEvent, string technician, double minutesAgo, bool opened = true)
        {
            fieldEvent.Assign(As("shira.levi"), IdOf(technician), fieldEvent.Version, Ago(minutesAgo));
            if (opened)
            {
                fieldEvent.Acknowledge(As(technician));
            }
        }

        void Move(FieldEvent fieldEvent, string user, EventStatus to, double minutesAgo, string? note = null) =>
            fieldEvent.ChangeStatus(As(user), to, note, expectedVersion: null, expectedAssignment: null, Ago(minutesAgo));

        var valve = await ReceiveAsync(260, "החלפת מגוף ראשי", "מגוף 6״ לא נסגר עד הסוף. נדרשת החלפה.", "רח׳ גולומב 18", 32.17877, 34.9014, Manual, "MAN-55003");
        Assign(valve, "dana.c", 240);
        Move(valve, "dana.c", EventStatus.InProgress, 220);
        Move(valve, "dana.c", EventStatus.WaitingForInfo, 180);

        var meterLeak = await ReceiveAsync(240, "דליפה ממד מים ראשי", "", "רח׳ סירקין 2", 32.18201, 34.9014, CallCenter, "106-883700");
        Assign(meterLeak, "avi.l", 230);
        Move(meterLeak, "avi.l", EventStatus.InProgress, 200);
        Move(meterLeak, "avi.l", EventStatus.Done, 146);

        var falseAlarm = await ReceiveAsync(180, "התרעת לחץ במגוף 14", "", "רח׳ קלישר 9", 32.17845, 34.91303, Pressure, "ACME-ALM-55790");
        Move(falseAlarm, "shira.levi", EventStatus.Cancelled, 170, "התרעת שווא");

        var waterQuality = await ReceiveAsync(
            160, "בקשה לבדיקת איכות מים", "תושב מבקש בדיקת איכות מים אחרי עבודות תשתית ברחוב.", "רח׳ גלבוע 3", 32.17271, 34.91131, CallCenter, "106-883811",
            Reporter("מדווח", "תושב · 050-•••-3318"));
        Assign(waterQuality, "ronit.p", 125);

        var manhole = await ReceiveAsync(
            151, "מכסה שוחה רופף", "מכסה שוחה זז כשרכב עובר מעליו, נשמע רעש חבטה. דווח ע״י פקח עירוני.", "רח׳ הבנים 12", 32.17334, 34.91228, Manual, "MAN-55120",
            Reporter("מדווח", "פקח עירוני"));

        var silentMeter = await ReceiveAsync(
            150, "מונה מים לא משדר 48 שעות", "המונה לא שלח קריאה ב-48 השעות האחרונות.", "רח׳ התבור 5", 32.17786, 34.90753, Meters, "WM-55-01922",
            Field("מונה", "WM-55-01922"), Field("קריאה אחרונה", "29.11 · 18:40"));
        Assign(silentMeter, "dana.c", 108, opened: false);

        var sewageSmell = await ReceiveAsync(
            130, "ריח ביוב בחצר בית ספר", "מנהלת בית הספר מדווחת על ריח חזק ליד שוחת הביוב בחצר האחורית.", "רח׳ תל חי 9", 32.18277, 34.9168, CallCenter, "106-883990",
            Reporter("מדווחת", "מנהלת בית הספר · 03-•••-2210"));
        Assign(sewageSmell, "muhammad.h", 116);
        Move(sewageSmell, "muhammad.h", EventStatus.InProgress, 90);
        Move(sewageSmell, "muhammad.h", EventStatus.WaitingForInfo, 66, "השער נעול");
        sewageSmell.AddMessage(As("muhammad.h"), "השער נעול. מחכה לאב-בית.", Ago(64));

        var pump = await ReceiveAsync(
            72,
            "תקלת משאבה בתחנת שאיבה 3",
            "משאבה 2 דיווחה על תקלה וירידת זרם לאפס. לחץ היציאה מהתחנה ירד. משאבה 1 ממשיכה לעבוד לבד ומחזיקה את הלחץ ברשת, אבל בלי גיבוי. התקלה חזרה פעמיים בשבוע האחרון, ובפעם הקודמת אופסה מרחוק.",
            "תחנה 3, רח׳ קרן היסוד", 32.17681, 34.91713, Scada, "PS3-20261201-0047",
            Field("תג SCADA", "PS3.P2.FAULT"), Field("זרם מנוע", "0 A", abnormal: true), Field("לחץ יציאה", "0.0 bar", abnormal: true));
        pump.SetPriority(As("shira.levi"), true);
        Assign(pump, "yossi.a", 67.5);
        Move(pump, "yossi.a", EventStatus.InProgress, 35);
        pump.AddMessage(As("yossi.a"), "הגעתי לתחנה. משאבה 2 לא מתניעה, יש ריח שרוף מהמנוע.", Ago(35));
        pump.AddMessage(As("shira.levi"), "שולחת את הטלפון של הספק בהודעה הבאה. צריך גיבוי?", Ago(33));
        pump.AddMessage(As("yossi.a"), "הפעלתי את משאבת הגיבוי. מחכה 20 דקות לבדיקת לחץ לפני סגירה.", Ago(14));

        var sidewalkLeak = await ReceiveAsync(
            6.3,
            "נזילה במדרכה מול בניין מגורים",
            "תושבת מדווחת על מים שנובעים מהמדרכה מול הכניסה לבניין, כשלושה מטרים מהמרזב. זרימה קבועה מהבוקר, השלולית מגיעה לכביש. לדבריה המים צלולים ואין ריח, והלחץ בברזים בדירה תקין. שכנים מהבניין הסמוך אמרו שראו את הנזילה כבר אתמול בערב, אז היא הייתה קטנה יותר.",
            "רח׳ ויצמן 96", 32.17456, 34.91228, CallCenter, "106-884213",
            Reporter("מדווחת", "תושבת · 054-•••-4417"), Field("מספר קריאה", "106-884213"));

        db.AssignmentRequests.Add(AssignmentRequest.Create(manhole, As("samer.k"), "אני 300 מטר משם. יש לי מכסה חלופי ברכב.", Ago(2)));
        db.AssignmentRequests.Add(AssignmentRequest.Create(sidewalkLeak, As("avi.l"), null, Ago(0.5)));

        // The last message of the pump event is still unread by the dispatchers.
        // עברית: ההודעה האחרונה באירוע המשאבה עדיין לא נקראה על ידי הסדרנים.
        foreach (var dispatcher in users.Values.Where(user => user.Role == UserRole.Dispatcher))
        {
            db.UnreadCounters.Add(new UnreadCounter { EventId = pump.Id, UserId = dispatcher.Id, Count = 1 });
        }

        await db.SaveChangesAsync();
    }

    private static async Task<Dictionary<string, User>> AddUsersAsync(BackendDbContext db, IPasswordHasher<User> passwords, string password)
    {
        User[] users =
        [
            new("shira.levi", "שירה לוי", UserRole.Dispatcher),
            new("alon.m", "אלון מזרחי", UserRole.Dispatcher),
            new("tamar.g", "תמר גולן", UserRole.Dispatcher),
            new("yossi.a", "יוסי אברהם", UserRole.Technician),
            new("avi.l", "אבי לוי", UserRole.Technician),
            new("muhammad.h", "מוחמד חאג׳", UserRole.Technician),
            new("ronit.p", "רונית פרץ", UserRole.Technician),
            new("samer.k", "סאמר חורי", UserRole.Technician),
            new("dana.c", "דנה כהן", UserRole.Technician),
            new("igor.s", "איגור שפירא", UserRole.Technician),
            new("michal.b", "מיכל ברק", UserRole.Technician),
        ];

        foreach (var user in users)
        {
            user.SetPasswordHash(passwords.HashPassword(user, password));
        }

        db.Users.AddRange(users);
        await db.SaveChangesAsync();
        return users.ToDictionary(user => user.UserName);
    }

    private static EventField Field(string label, string value, bool abnormal = false) =>
        new() { Label = label, Value = value, Abnormal = abnormal };

    /// <summary>
    /// Contact details of the person who reported; dispatchers only.
    /// עברית: פרטי הקשר של מי שדיווח; לסדרנים בלבד.
    /// </summary>
    private static EventField Reporter(string label, string value) =>
        new() { Label = label, Value = value, DispatcherOnly = true };
}
