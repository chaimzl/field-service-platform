namespace FieldService.Agent.Simulator;

/// <summary>
/// The source simulator: one page, served by the Agent at `/simulator/`, that lets a person send a
/// report the way an external source does. It is a demo tool for reviewers, not part of the product.
/// The page only calls the Agent's own ingress (`/ingress/v1/events` and the receipts) with the key
/// the person types, so a report from it takes exactly the path of a real one:
/// source -> Agent -> Backend -> both clients.
/// It is served only when `Simulator:Enabled` is true; otherwise `/simulator/` does not exist.
///
/// עברית: סימולטור המקור: עמוד אחד שה-Agent מגיש בכתובת ‎/simulator/‎, ומאפשר לאדם לשלוח דיווח
/// כמו שמקור חיצוני עושה. זה כלי הדגמה לבודקים, לא חלק מהמוצר.
/// העמוד קורא רק ל-ingress של ה-Agent עצמו (‎/ingress/v1/events‎ והקבלות) עם המפתח שהאדם מקליד,
/// ולכן דיווח ממנו עובר בדיוק את המסלול של דיווח אמיתי: מקור -> Agent -> Backend -> שני הלקוחות.
/// הוא מוגש רק כש-Simulator:Enabled הוא true; אחרת ‎/simulator/‎ לא קיים.
/// </summary>
public static class SimulatorPage
{
    public const string Path = "/simulator/";

    private const string ResourceName = "FieldService.Agent.Simulator.simulator.html";

    public static void MapSimulator(this WebApplication app)
    {
        if (!app.Configuration.GetValue<bool>("Simulator:Enabled"))
        {
            return;
        }

        var page = ReadPage();

        // The page's relative addresses need the trailing slash. Routing ignores that slash, so one
        // route serves both addresses and sends the one without it to the one with it.
        // עברית: הכתובות היחסיות בעמוד צריכות את הלוכסן שבסוף. הניתוב (routing) מתעלם מהלוכסן הזה,
        // ולכן נתיב אחד משרת את שתי הכתובות ומפנה את זו שבלעדיו לזו שאיתו.
        app.MapGet(Path, (HttpRequest request) => request.Path.Value!.EndsWith('/')
            ? Results.Content(page, "text/html; charset=utf-8")
            : Results.Redirect(Path));
    }

    private static string ReadPage()
    {
        using var stream = typeof(SimulatorPage).Assembly.GetManifestResourceStream(ResourceName)
            ?? throw new InvalidOperationException($"{ResourceName} is not embedded in the Agent");
        using var reader = new StreamReader(stream);
        return reader.ReadToEnd();
    }
}
