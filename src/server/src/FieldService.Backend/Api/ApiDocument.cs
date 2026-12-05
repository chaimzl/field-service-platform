using System.Reflection;
using System.Text.Json;
using System.Text.Json.Nodes;
using System.Text.Json.Serialization.Metadata;
using FieldService.Backend.Realtime;
using FieldService.Domain;
using Microsoft.AspNetCore.OpenApi;
using Microsoft.OpenApi;

namespace FieldService.Backend.Api;

/// <summary>
/// The OpenAPI document of the clients' API, built from the routes and the types of Api/Contracts.cs.
/// (The ingest API of the Agent has a document of its own: see Ingest/IngestDocument.cs.)
/// The server is the source of truth: a Debug build writes the document to contract/openapi.json, and
/// the clients generate their types and REST services from it (`npm run api:generate`).
/// The document says what the clients see: the paths without the `/api` prefix, the C# names without
/// `Dto`, a property is required unless it may be null or has a default value, and it also lists what
/// no route returns: the payloads of the hub messages and the problem answer.
///
/// עברית: מסמך ה-OpenAPI של ה-API של הלקוחות, שנבנה מנקודות הקצה ומהטיפוסים של Api/Contracts.cs.
/// (ל-API של הקליטה מה-Agent יש מסמך משלו: ראו Ingest/IngestDocument.cs.)
/// השרת הוא מקור האמת: build של Debug כותב את המסמך ל-contract/openapi.json, והלקוחות מייצרים ממנו
/// את הטיפוסים ואת שירותי ה-REST שלהם (npm run api:generate).
/// המסמך אומר את מה שהלקוחות רואים: הנתיבים בלי הקידומת /api, שמות ה-C# בלי Dto, שדה הוא חובה אלא אם
/// הוא יכול להיות null או שיש לו ערך ברירת מחדל, והוא מפרט גם את מה ששום נקודת קצה לא מחזירה:
/// ה-payloads של הודעות ה-hub ואת תשובת הבעיה (problem).
/// </summary>
public static class ApiDocument
{
    public const string Version = "0.4.0";

    /// <summary>
    /// True while the build runs the app only to write the document. The app then must not touch the database.
    /// עברית: אמת כשה-build מריץ את האפליקציה רק כדי לכתוב את המסמך. אז אסור לאפליקציה לגעת במסד הנתונים.
    /// </summary>
    public static bool IsBeingWritten { get; } = Assembly.GetEntryAssembly()?.GetName().Name == "GetDocument.Insider";

    private static readonly Dictionary<string, string> SchemaNames = new()
    {
        ["EventSourceDto"] = "FieldEventSource",
        ["PushKeys"] = "PushSubscriptionRequestKeys",
    };

    private static readonly Type[] HubPayloads = [typeof(EventRef), typeof(AssignmentRequestRef), typeof(NotificationRef), typeof(TechnicianPresence)];

    public static IServiceCollection AddApiDocument(this IServiceCollection services) =>
        services.AddOpenApi(options =>
        {
            options.OpenApiVersion = OpenApiSpecVersion.OpenApi3_0;
            options.ShouldInclude = description => description.RelativePath?.StartsWith(ApiRoutes.Prefix.TrimStart('/') + "/") == true;
            options.CreateSchemaReferenceId = SchemaName;
            options.AddSchemaTransformer(MarkRequiredAndNullable);
            options.AddDocumentTransformer(DescribeDocument);
        });

    private static string? SchemaName(JsonTypeInfo type)
    {
        var name = OpenApiOptions.CreateDefaultSchemaReferenceId(type);
        if (name is null)
        {
            return null;
        }

        return SchemaNames.TryGetValue(name, out var renamed) ? renamed : name.EndsWith("Dto") ? name[..^3] : name;
    }

    /// <summary>
    /// A property is required unless it may be null or its constructor parameter has a default value.
    /// The C# nullability decides, so the document says exactly what the server sends and accepts.
    /// עברית: שדה הוא חובה אלא אם הוא יכול להיות null או שלפרמטר שלו בבנאי יש ערך ברירת מחדל.
    /// ה-nullability של C# קובעת, כך שהמסמך אומר בדיוק מה השרת שולח ומקבל.
    /// </summary>
    internal static Task MarkRequiredAndNullable(OpenApiSchema schema, OpenApiSchemaTransformerContext context, CancellationToken cancellationToken)
    {
        // An enum travels as its name, so its schema is a string.
        // עברית: enum עובר כשם שלו, ולכן הסכמה שלו היא מחרוזת.
        if (schema.Enum is { Count: > 0 } && schema.Type is null)
        {
            schema.Type = JsonSchemaType.String;
        }

        if (context.JsonTypeInfo.Kind != JsonTypeInfoKind.Object || schema.Properties is not { Count: > 0 })
        {
            return Task.CompletedTask;
        }

        schema.Required = context.JsonTypeInfo.Properties
            .Where(property => !property.IsGetNullable && property.AssociatedParameter?.HasDefaultValue != true)
            .Select(property => property.Name)
            .Where(schema.Properties.ContainsKey)
            .ToHashSet();
        return Task.CompletedTask;
    }

    private static OpenApiSchemaReference? NullableReference(IOpenApiSchema? schema) =>
        schema is OpenApiSchema { OneOf: { Count: 2 } branches } ? branches.OfType<OpenApiSchemaReference>().SingleOrDefault() : null;

    private static async Task DescribeDocument(OpenApiDocument document, OpenApiDocumentTransformerContext context, CancellationToken cancellationToken)
    {
        document.Info = new OpenApiInfo
        {
            Title = "Field Event Management API",
            Version = Version,
            Description = "Written by the Backend from its routes (FieldService.Backend/Api). Do not edit; build the server instead. "
                + "Both clients call the API under their own prefix (/dispatcher/api, /technician/api) with the session cookie; "
                + "a call that changes something repeats the XSRF-TOKEN cookie in the X-XSRF-TOKEN header. "
                + "A rejected request is an RFC 7807 Problem with a stable code. The hub (hubs/events) sends the payloads listed here.",
        };
        // Each client has its own API address; the generated client code takes its address from orval.config.ts.
        // עברית: לכל לקוח כתובת API משלו; קוד הלקוח המיוצר לוקח את הכתובת שלו מ-orval.config.ts.
        document.Servers =
        [
            new OpenApiServer { Url = Session.DispatcherPrefix + ApiRoutes.Prefix, Description = "Dispatcher console" },
            new OpenApiServer { Url = Session.TechnicianPrefix + ApiRoutes.Prefix, Description = "Technician app" },
        ];

        // The clients call the paths relative to their API address, so the prefix is not part of them.
        // עברית: הלקוחות קוראים לנתיבים יחסית לכתובת ה-API שלהם, ולכן הקידומת אינה חלק מהם.
        var paths = new OpenApiPaths();
        foreach (var (path, item) in document.Paths)
        {
            paths.Add(path[ApiRoutes.Prefix.Length..], item);
        }

        document.Paths = paths;

        // A property that may be null and refers to another schema is written as `allOf` + `nullable`,
        // the OpenAPI 3.0 form; the `oneOf` with a null branch gives the clients a needless extra type.
        // עברית: שדה שיכול להיות null ומפנה לסכמה אחרת נכתב כ-allOf + nullable, הצורה של OpenAPI 3.0;
        // ה-oneOf עם ענף null נותן ללקוחות טיפוס נוסף מיותר.
        foreach (var schema in document.Components?.Schemas?.Values.OfType<OpenApiSchema>() ?? [])
        {
            foreach (var (name, property) in schema.Properties?.ToList() ?? [])
            {
                if (NullableReference(property) is { } reference)
                {
                    schema.Properties![name] = new OpenApiSchema { AllOf = [reference], Type = JsonSchemaType.Null };
                }
            }
        }

        // An optional request body is already marked `required: false`; its schema is the plain reference.
        // עברית: גוף בקשה שאינו חובה כבר מסומן required: false; הסכמה שלו היא ההפניה עצמה.
        var bodies = document.Paths.Values
            .SelectMany(path => path.Operations?.Values ?? Enumerable.Empty<OpenApiOperation>())
            .SelectMany(operation => operation.RequestBody?.Content?.Values ?? Enumerable.Empty<OpenApiMediaType>());
        foreach (var body in bodies)
        {
            if (NullableReference(body.Schema) is { } reference)
            {
                body.Schema = reference;
            }
        }

        foreach (var type in HubPayloads)
        {
            document.AddComponent(type.Name, await context.GetOrCreateSchemaAsync(type, null, cancellationToken));
        }

        document.AddComponent("ProblemCode", new OpenApiSchema
        {
            Type = JsonSchemaType.String,
            Enum = [.. Enum.GetNames<ProblemCode>().Select(name => (JsonNode)JsonNamingPolicy.SnakeCaseLower.ConvertName(name))],
        });
        document.AddComponent("Problem", new OpenApiSchema
        {
            Type = JsonSchemaType.Object,
            Required = new HashSet<string> { "title", "status", "code" },
            Properties = new Dictionary<string, IOpenApiSchema>
            {
                ["title"] = new OpenApiSchema { Type = JsonSchemaType.String },
                ["status"] = new OpenApiSchema { Type = JsonSchemaType.Integer, Format = "int32" },
                ["code"] = new OpenApiSchemaReference("ProblemCode", document),
                ["currentVersion"] = new OpenApiSchema { Type = JsonSchemaType.Integer, Format = "int32" },
            },
        });
    }
}
