using FieldService.Agent.Backend;
using FieldService.Agent.Ingress;
using FieldService.Agent.Ingress.Adapters;
using FieldService.Agent.Outbox;
using FieldService.Agent.Simulator;
using Microsoft.EntityFrameworkCore;

// The Agent: a separate process that stands between the external sources and the Backend.
// It identifies the source, checks the report, stores it in its own database, and delivers it.
// It does not assign technicians and knows nothing about the life of an event.
// Because it stores before it answers, a source is never told "accepted" for a report that can be lost,
// and the sources can go on reporting while the Backend is down.
//
// עברית: ה-Agent: תהליך נפרד שעומד בין המקורות החיצוניים ל-Backend.
// הוא מזהה את המקור, בודק את הדיווח, שומר אותו במסד הנתונים שלו, ומוסר אותו.
// הוא לא מקצה טכנאים ולא יודע דבר על מחזור החיים של אירוע.
// מכיוון שהוא שומר לפני שהוא עונה, מקור לעולם לא שומע "התקבל" על דיווח שעלול ללכת לאיבוד,
// והמקורות יכולים להמשיך לדווח כשה-Backend למטה.

var builder = WebApplication.CreateBuilder(args);
var services = builder.Services;
var configuration = builder.Configuration;

services.Configure<AgentOptions>(configuration.GetSection("Agent"));
services.Configure<BackendOptions>(configuration.GetSection("Backend"));
services.AddSingleton(TimeProvider.System);

services.AddDbContext<AgentDbContext>(options =>
    options.UseSqlServer(AgentDbContext.ConnectionString(configuration, builder.Environment.ContentRootPath)));

// The Agent listens on an HTTPS address only (Properties/launchSettings.json), and it refuses to
// call the Backend over anything else: its key and the reports travel on that connection.
// The one exception is a private network between containers, and it must be allowed on purpose
// (see BackendOptions.Address). The Backend is called through IIngestClient, which NSwag generates
// from the document the Backend publishes (Backend/BackendClient.cs).
// עברית: ה-Agent מאזין רק בכתובת HTTPS (Properties/launchSettings.json), והוא מסרב לקרוא ל-Backend
// בכל דרך אחרת: המפתח שלו והדיווחים עוברים בחיבור הזה.
// היוצא מן הכלל היחיד הוא רשת פרטית בין קונטיינרים, וצריך להתיר אותו בכוונה
// (ראו BackendOptions.Address). הקריאה ל-Backend עוברת דרך IIngestClient, ש-NSwag מייצר
// מהמסמך שה-Backend מפרסם (Backend/BackendClient.cs).
services.AddIngestClient();
services.AddScoped<IOutboxDelivery, OutboxDelivery>();
services.AddHostedService<OutboxForwarder>();

// The intake of reports, and the adapter of every source that sends its own format.
// עברית: הקליטה (intake) של דיווחים, וה-adapter של כל מקור ששולח פורמט משלו.
services.AddScoped<IReportIntake, ReportIntake>();
services.AddSingleton<ISourceAdapter<ScadaAlarm>, ScadaAlarmAdapter>();
services.AddIngressDocument();

var app = builder.Build();

if (configuration.GetValue<bool>("Database:MigrateOnStartup"))
{
    await using var scope = app.Services.CreateAsyncScope();
    await scope.ServiceProvider.GetRequiredService<AgentDbContext>().Database.MigrateAsync();
}

app.MapIngress();
app.MapSimulator();

// In development the ingress API is described at /openapi/v1.json, with Swagger UI at /swagger.
// Outside development neither is served, so the API is not described to anyone who reaches the Agent.
// עברית: בפיתוח ה-API של הקליטה מתואר בכתובת ‎/openapi/v1.json‎, עם Swagger UI בכתובת ‎/swagger‎.
// מחוץ לפיתוח אף אחד מהם אינו מוגש, כדי לא לתאר את ה-API לכל מי שמגיע ל-Agent.
if (app.Environment.IsDevelopment())
{
    app.MapOpenApi();
    app.UseSwaggerUI(options => options.SwaggerEndpoint("/openapi/v1.json", "Ingress API of the Agent"));
}

// "Ready" means the Agent can store a report. It does not depend on the Backend:
// accepting reports while the Backend is down is the reason the Agent exists.
// עברית: "מוכן" פירושו שה-Agent יכול לשמור דיווח. זה לא תלוי ב-Backend:
// קבלת דיווחים כשה-Backend למטה היא הסיבה שה-Agent קיים.
app.MapGet("/health", async (AgentDbContext db) =>
    await db.Database.CanConnectAsync() ? Results.Ok(new { status = "ok" }) : Results.StatusCode(StatusCodes.Status503ServiceUnavailable));

app.Run();

/// <summary>
/// Lets the tests start the Agent in their own process.
/// עברית: מאפשר לבדיקות להפעיל את ה-Agent בתוך התהליך שלהן.
/// </summary>
public partial class Program;
