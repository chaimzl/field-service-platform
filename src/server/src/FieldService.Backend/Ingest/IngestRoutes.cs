using System.Security.Cryptography;
using System.Text;
using FieldService.Backend.Application;
using FieldService.Domain;

namespace FieldService.Backend.Ingest;

/// <summary>
/// The entry of events into the system: the Agent delivers every report it accepted from a source.
/// It is not part of the clients' API, and it has its own API document (see IngestDocument).
/// It is protected by a secret that only the Agent knows, sent in the `X-Agent-Key` header.
///
/// עברית: הכניסה של אירועים למערכת: ה-Agent מוסר כל דיווח שקיבל ממקור (source).
/// זה לא חלק מה-API של הלקוחות, ויש לו מסמך API משלו (ראו IngestDocument).
/// הוא מוגן בסוד שרק ה-Agent מכיר, שנשלח ב-header ‏X-Agent-Key.
/// </summary>
public static class IngestRoutes
{
    public const string Events = "/internal/ingest/events";

    /// <summary>
    /// The header that carries the shared secret between the Agent and the Backend.
    /// עברית: ה-header שנושא את הסוד המשותף בין ה-Agent ל-Backend.
    /// </summary>
    public const string AgentKeyHeader = "X-Agent-Key";

    public static void MapIngest(this WebApplication app)
    {
        // The key is read from the request, not bound as a parameter: the document describes it once,
        // as a security scheme, and the Agent's generated client does not take it on every call.
        // עברית: המפתח נקרא מהבקשה ולא נקשר כפרמטר: המסמך מתאר אותו פעם אחת, כ-security scheme,
        // והלקוח המיוצר של ה-Agent לא מקבל אותו בכל קריאה.
        app.MapPost(Events, async (IncomingEventV1 report, HttpRequest request, IConfiguration configuration, IncomingEvents incoming) =>
        {
            if (!SecretsMatch(request.Headers[AgentKeyHeader], configuration["Ingest:AgentKey"]))
            {
                throw new ProblemException(ProblemCode.InvalidCredentials, "Unknown agent");
            }

            if (string.IsNullOrWhiteSpace(report.Title) || string.IsNullOrWhiteSpace(report.Location?.Address) || string.IsNullOrWhiteSpace(report.ExternalEventId))
            {
                throw new ProblemException(ProblemCode.ValidationFailed, "title, location.address and externalEventId are required");
            }

            return TypedResults.Ok(await incoming.RegisterAsync(report));
        })
        .WithName("deliverIncomingEvent")
        .WithTags(IngestDocument.Name);
    }

    private static bool SecretsMatch(string? given, string? expected) =>
        !string.IsNullOrEmpty(given)
        && !string.IsNullOrEmpty(expected)
        && CryptographicOperations.FixedTimeEquals(Encoding.UTF8.GetBytes(given), Encoding.UTF8.GetBytes(expected));
}
