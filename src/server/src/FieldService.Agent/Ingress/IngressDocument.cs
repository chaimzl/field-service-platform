using Microsoft.OpenApi;

namespace FieldService.Agent.Ingress;

/// <summary>
/// The OpenAPI document of the Agent's ingress API: the routes a source reports to (Ingress/IngressRoutes.cs).
/// It is served in development only, at /openapi/v1.json, with Swagger UI at /swagger. No client is
/// generated from it, so unlike the Backend's documents it is not written to contract/.
/// עברית: מסמך ה-OpenAPI של ה-API שה-Agent חושף למקורות: הנתיבים שמקור מדווח אליהם (Ingress/IngressRoutes.cs).
/// הוא מוגש רק בפיתוח, בכתובת ‎/openapi/v1.json‎, עם Swagger UI בכתובת ‎/swagger‎. שום לקוח לא מיוצר ממנו,
/// ולכן, בשונה מהמסמכים של ה-Backend, הוא לא נכתב ל-contract/.
/// </summary>
public static class IngressDocument
{
    public static IServiceCollection AddIngressDocument(this IServiceCollection services) =>
        services.AddOpenApi(options =>
        {
            options.ShouldInclude = description => description.RelativePath?.StartsWith(IngressRoutes.Prefix.TrimStart('/') + "/") == true;
            options.AddDocumentTransformer((document, context, cancellationToken) =>
            {
                document.Info = new OpenApiInfo
                {
                    Title = "Field Event Management Agent: ingress API",
                    Version = "v1",
                    Description = "The routes a source reports to. Every call carries the source's key in the "
                        + IngressRoutes.ApiKeyHeader + " header. A source in the standard format posts to /events; "
                        + "a source with its own format posts to its adapter's address (/scada/alarms). "
                        + "A report is accepted with a receipt (202), and /receipts/{receiptId} says whether the Backend has it.",
                };
                return Task.CompletedTask;
            });
        });
}
