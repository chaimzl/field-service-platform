using FieldService.Backend.Api;
using Microsoft.OpenApi;

namespace FieldService.Backend.Ingest;

/// <summary>
/// The OpenAPI document of the ingest API, apart from the clients' document. A Debug build writes it to
/// contract/openapi_ingest.json, and the Agent generates its client from it with NSwag (`IIngestClient`).
/// So the Agent knows the Backend only through a published document, as any other service would,
/// and the Backend may change its inside freely as long as the document stays the same.
/// The secret is described once, as an API key in the `X-Agent-Key` header, not as a parameter of the call.
///
/// עברית: מסמך ה-OpenAPI של ה-API של הקליטה (ingest), בנפרד ממסמך הלקוחות. build של Debug כותב אותו
/// ל-contract/openapi_ingest.json, וה-Agent מייצר ממנו את הלקוח שלו בעזרת NSwag ‏(IIngestClient).
/// כך ה-Agent מכיר את ה-Backend רק דרך מסמך שפורסם, כמו כל שירות אחר,
/// וה-Backend רשאי לשנות את הפנים שלו כל עוד המסמך נשאר זהה.
/// הסוד מתואר פעם אחת, כמפתח API ב-header ‏X-Agent-Key, ולא כפרמטר של הקריאה.
/// </summary>
public static class IngestDocument
{
    public const string Name = "ingest";
    public const string Version = "1.0.0";
    private const string AgentKeyScheme = "agentKey";

    public static IServiceCollection AddIngestDocument(this IServiceCollection services) =>
        services.AddOpenApi(Name, options =>
        {
            options.OpenApiVersion = OpenApiSpecVersion.OpenApi3_0;
            options.ShouldInclude = description => "/" + description.RelativePath == IngestRoutes.Events;
            options.AddSchemaTransformer(ApiDocument.MarkRequiredAndNullable);
            options.AddDocumentTransformer((document, _, _) =>
            {
                document.Info = new OpenApiInfo
                {
                    Title = "Field Event Management ingest API",
                    Version = Version,
                    Description = "Written by the Backend from its ingest route (FieldService.Backend/Ingest). Do not edit; build the server instead. "
                        + "The Agent delivers every report it accepted from a source. The answer is the same for a report that was already stored. "
                        + "400 or 422: the report will never be accepted. 401 or 403: the agent key is wrong. Any other failure may be retried with the same messageId.",
                };
                document.AddComponent<IOpenApiSecurityScheme>(AgentKeyScheme, new OpenApiSecurityScheme
                {
                    Type = SecuritySchemeType.ApiKey,
                    In = ParameterLocation.Header,
                    Name = IngestRoutes.AgentKeyHeader,
                    Description = "The secret shared by the Agent and the Backend (Ingest:AgentKey on the Backend, Backend:Key on the Agent).",
                });
                document.Security = [new OpenApiSecurityRequirement { [new OpenApiSecuritySchemeReference(AgentKeyScheme, document)] = [] }];
                return Task.CompletedTask;
            });
        });
}
