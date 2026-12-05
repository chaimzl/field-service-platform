using Microsoft.Extensions.Options;

namespace FieldService.Agent.Backend;

public sealed class BackendOptions
{
    /// <summary>
    /// The header that carries the Agent's key. The Backend's document describes it as an API key
    /// (contract/openapi_ingest.json), so the generated client does not send it by itself.
    /// עברית: ה-header שנושא את המפתח של ה-Agent. המסמך של ה-Backend מתאר אותו כמפתח API
    /// (contract/openapi_ingest.json), ולכן הלקוח המיוצר לא שולח אותו בעצמו.
    /// </summary>
    public const string AgentKeyHeader = "X-Agent-Key";

    public string Url { get; set; } = "";

    /// <summary>
    /// The secret this Agent presents to the Backend.
    /// עברית: הסוד שה-Agent הזה מציג ל-Backend.
    /// </summary>
    public string Key { get; set; } = "";

    /// <summary>
    /// Lets Url be a plain HTTP address. Only for a private network that nobody else can listen on,
    /// like the one between containers on one machine (docker-compose.yml). Anywhere else it stays off.
    /// עברית: מאפשר ל-Url להיות כתובת HTTP רגילה. רק לרשת פרטית שאיש אחר אינו יכול להאזין לה,
    /// כמו הרשת שבין קונטיינרים במחשב אחד (docker-compose.yml). בכל מקום אחר זה נשאר כבוי.
    /// </summary>
    public bool AllowPlainHttp { get; set; }

    /// <summary>
    /// The address of the Backend. A plain HTTP address is refused unless it was allowed on purpose:
    /// the Agent's key and the reports travel on that connection.
    /// עברית: הכתובת של ה-Backend. כתובת HTTP רגילה נדחית, אלא אם הותרה בכוונה:
    /// המפתח של ה-Agent והדיווחים עוברים בחיבור הזה.
    /// </summary>
    public Uri Address()
    {
        var address = new Uri(Url);
        if (address.Scheme != Uri.UriSchemeHttps && !AllowPlainHttp)
        {
            throw new InvalidOperationException(
                "Backend:Url must be an https address (Backend:AllowPlainHttp permits http inside a private network)");
        }

        return address;
    }
}

/// <summary>
/// Registers the Agent's client of the Backend: `IIngestClient`, which NSwag generates from the document
/// the Backend publishes (Backend/ingest.nswag). The client is typed: the address, the time limit and
/// the Agent's key are set here once, and the code that delivers only calls `DeliverIncomingEventAsync`.
///
/// עברית: רושם את הלקוח של ה-Agent מול ה-Backend: IIngestClient, ש-NSwag מייצר מהמסמך שה-Backend
/// מפרסם (Backend/ingest.nswag). הלקוח הוא typed client: הכתובת, מגבלת הזמן והמפתח של ה-Agent
/// נקבעים כאן פעם אחת, והקוד שמוסר רק קורא ל-DeliverIncomingEventAsync.
/// </summary>
public static class BackendClient
{
    /// <summary>
    /// The name of the client's HttpClient. A test replaces its handler by this name.
    /// עברית: השם של ה-HttpClient של הלקוח. בדיקה מחליפה את ה-handler שלו לפי השם הזה.
    /// </summary>
    public const string HttpClientName = nameof(IIngestClient);

    public static IServiceCollection AddIngestClient(this IServiceCollection services)
    {
        services.AddHttpClient<IIngestClient, IngestClient>(HttpClientName, (provider, client) =>
        {
            var backend = provider.GetRequiredService<IOptions<BackendOptions>>().Value;

            // The generated paths are relative, so the address ends with a slash: a Backend behind a path
            // prefix keeps it.
            // עברית: הנתיבים המיוצרים יחסיים, ולכן הכתובת מסתיימת בלוכסן: Backend שיושב מאחורי קידומת
            // נתיב שומר עליה.
            var address = backend.Address().ToString();
            client.BaseAddress = new Uri(address.EndsWith('/') ? address : address + "/");
            client.Timeout = TimeSpan.FromSeconds(10);
            client.DefaultRequestHeaders.TryAddWithoutValidation(BackendOptions.AgentKeyHeader, backend.Key);
        });
        return services;
    }
}
