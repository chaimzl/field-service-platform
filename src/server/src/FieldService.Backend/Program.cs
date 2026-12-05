using System.Text.Json;
using System.Text.Json.Serialization;
using FieldService.Backend.Api;
using FieldService.Backend.Application;
using FieldService.Backend.Ingest;
using FieldService.Backend.Notifications;
using FieldService.Backend.Persistence;
using FieldService.Backend.Realtime;
using FieldService.Domain;
using Microsoft.AspNetCore.Authentication.Cookies;
using Microsoft.AspNetCore.DataProtection;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;

// The Backend: one process that holds the REST API of both clients, the real-time hub,
// the entry for reports from the Agent, and the worker that sends Web Push.
// Folders: Api (HTTP), Application (use cases), Persistence (database), Realtime (hub), Notifications (push).
// The rules of an event are in the FieldService.Domain project, which knows none of these.
//
// עברית: ה-Backend: תהליך אחד שמחזיק את ה-REST API של שני הלקוחות, את ה-hub לזמן אמת,
// את הכניסה לדיווחים מה-Agent, ואת ה-worker ששולח התראות Push.
// תיקיות: Api (HTTP), Application (תרחישי שימוש), Persistence (מסד נתונים), Realtime (hub), Notifications (push).
// הכללים של אירוע נמצאים בפרויקט FieldService.Domain, שלא מכיר אף אחד מאלה.

var builder = WebApplication.CreateBuilder(args);
var services = builder.Services;
var configuration = builder.Configuration;
var contentRoot = builder.Environment.ContentRootPath;

// ── database · מסד נתונים ───────────────────────────────────────────────────────────

services.AddDbContext<BackendDbContext>(options => options.UseSqlServer(LocalDatabase.ConnectionString(configuration, contentRoot)));

// ── session and roles · סשן ותפקידים ────────────────────────────────────────────────────

services
    .AddAuthentication(CookieAuthenticationDefaults.AuthenticationScheme)
    .AddCookie(options =>
    {
        options.Cookie.Name = Session.CookieName;
        options.Cookie.HttpOnly = true;
        options.Cookie.SameSite = SameSiteMode.Strict;
        options.Cookie.SecurePolicy = CookieSecurePolicy.Always;
        options.ExpireTimeSpan = Session.Length;
        options.SlidingExpiration = false;

        // An API answers with a status code, not with a redirect to a login page.
        // עברית: API עונה בקוד סטטוס, לא בהפניה למסך כניסה.
        options.Events.OnRedirectToLogin = context =>
            ProblemHandling.WriteAsync(context.HttpContext, StatusCodes.Status401Unauthorized, ProblemCode.InvalidCredentials, "Sign in again");
        options.Events.OnRedirectToAccessDenied = context =>
            ProblemHandling.WriteAsync(context.HttpContext, StatusCodes.Status403Forbidden, ProblemCode.Forbidden, "Your role may not do this");
    });

// The session cookie is encrypted with keys that ASP.NET Core creates by itself. Inside a container
// they would be lost with every restart, and everyone would have to sign in again. When a folder
// that outlives the container is given (a volume), the keys are kept there.
// עברית: ה-cookie של הסשן מוצפן במפתחות ש-ASP.NET Core יוצר בעצמו. בתוך קונטיינר הם היו אובדים
// בכל הפעלה מחדש, וכולם היו צריכים להיכנס שוב. כשניתנת תיקייה ששורדת את הקונטיינר (volume),
// המפתחות נשמרים בה.
if (configuration["DataProtection:Folder"] is { Length: > 0 } keysFolder)
{
    services.AddDataProtection().PersistKeysToFileSystem(new DirectoryInfo(Path.GetFullPath(keysFolder, contentRoot)));
}

services.AddAuthorizationBuilder()
    .AddPolicy(Session.DispatcherPolicy, policy => policy.RequireRole(Session.RoleName(UserRole.Dispatcher)));

services.AddHttpContextAccessor();
services.AddScoped<ICurrentUser, CurrentUser>();
services.AddSingleton<IPasswordHasher<User>, PasswordHasher<User>>();

// ── application services · שירותי האפליקציה ──────────────────────────────────────────────

services.AddSingleton(TimeProvider.System);
services.AddScoped<UserDirectory>();
services.AddScoped<EventCommands>();
services.AddScoped<EventQueries>();
services.AddScoped<AssignmentRequests>();
services.AddScoped<IncomingEvents>();
services.AddScoped<IdempotentCommands>();
services.AddScoped<AfterCommit>();
services.AddScoped<Notifier>();
services.AddScoped<ApiMapper>();

// ── real time · זמן אמת ───────────────────────────────────────────────────────────────

services.AddSignalR();
services.AddSingleton<Presence>();
services.AddSingleton<RealtimePublisher>();

// ── notifications · התראות ───────────────────────────────────────────────────────────

services.Configure<NotificationOptions>(configuration.GetSection("Notifications"));
services.Configure<PushOptions>(configuration.GetSection("Push"));
services.AddSingleton(provider => VapidKeys.Load(provider.GetRequiredService<IOptions<PushOptions>>().Value, contentRoot));
services.AddHttpClient<IWebPushSender, WebPushSender>();
services.AddScoped<IPushDelivery, PushDelivery>();
if (!ApiDocument.IsBeingWritten)
{
    services.AddHostedService<PushDeliveryWorker>();
}

// Enum values travel in camelCase: "inProgress", "eventAssigned". A number travels only as a number,
// so the API document gives it one type. The API document lists both the same way.
// עברית: ערכי enum עוברים ב-camelCase: "inProgress", "eventAssigned". מספר עובר רק כמספר,
// כך שמסמך ה-API נותן לו סוג אחד. מסמך ה-API מפרט את שניהם באותה צורה.
services.ConfigureHttpJsonOptions(options =>
{
    options.SerializerOptions.Converters.Add(new JsonStringEnumConverter(JsonNamingPolicy.CamelCase));
    options.SerializerOptions.NumberHandling = JsonNumberHandling.Strict;
});

// ── API document · מסמך ה-API ─────────────────────────────────────────────────────────────

services.AddApiDocument();
services.AddIngestDocument();

var app = builder.Build();

// The build runs the app to write the API document (contract/openapi.json); it must not reach the database.
// עברית: ה-build מריץ את האפליקציה כדי לכתוב את מסמך ה-API (contract/openapi.json); אסור לה להגיע למסד הנתונים.
if (!ApiDocument.IsBeingWritten)
{
    await Startup.PrepareDatabaseAsync(app);
}

// Every channel is HTTPS, in development too: the server listens on an HTTPS address only
// (Properties/launchSettings.json), and the session cookies are marked Secure. If a deployment
// also opens a plain HTTP address, a request to it is sent on to HTTPS, and outside development
// the browser is told to remember that (HSTS).
// A container is the other way around: it listens on plain HTTP, and what stands in front of it
// ends the TLS (see backend.Dockerfile).
// עברית: כל ערוץ הוא HTTPS, גם בפיתוח: השרת מאזין רק בכתובת HTTPS
// (Properties/launchSettings.json), וה-cookies של הסשן מסומנים Secure. אם פריסה (deployment)
// פותחת גם כתובת HTTP רגילה, בקשה אליה מופנית ל-HTTPS, ומחוץ לפיתוח הדפדפן מתבקש לזכור זאת (HSTS).
// קונטיינר הוא ההפך: הוא מאזין ב-HTTP רגיל, ומה שעומד לפניו מסיים את ה-TLS (ראו backend.Dockerfile).
if (!app.Environment.IsDevelopment())
{
    app.UseHsts();
}

app.UseHttpsRedirection();

// Each client calls the server under its own prefix; from here on the paths are the same for both.
// The prefix is kept in `PathBase`, and the session cookies are limited to it (see Api/Session.cs).
// Routing must come after it, so that an endpoint is chosen by the path without the prefix.
// עברית: כל לקוח קורא לשרת תחת הקידומת שלו; מכאן והלאה הנתיבים זהים לשניהם.
// הקידומת נשמרת ב-PathBase, וה-cookies של הסשן מוגבלים אליה (ראו Api/Session.cs).
// הניתוב (routing) חייב לבוא אחריו, כדי שנקודת קצה תיבחר לפי הנתיב בלי הקידומת.
app.UseClientPrefix();
app.UseRouting();

app.UseProblemHandling();
app.UseAuthentication();
app.UseCsrfProtection();
app.UseAuthorization();

app.MapApi();
app.MapIngest();
app.MapHub<EventsHub>(EventsHub.Path);
app.MapGet("/health", () => new { status = "ok" });

// In development the documents are also served, at /openapi/v1.json and /openapi/ingest.json,
// with Swagger UI over both at /swagger. Outside development neither is served, so the API is not
// described to anyone who reaches the server.
// עברית: בפיתוח המסמכים מוגשים גם בכתובות ‎/openapi/v1.json‎ ו-‎/openapi/ingest.json‎, ו-Swagger UI
// מציג את שניהם בכתובת ‎/swagger‎. מחוץ לפיתוח אף אחד מהם אינו מוגש, כדי לא לתאר את ה-API לכל מי שמגיע לשרת.
if (app.Environment.IsDevelopment())
{
    app.MapOpenApi();
    app.UseSwaggerUI(options =>
    {
        options.SwaggerEndpoint("/openapi/v1.json", "Clients API (v1)");
        options.SwaggerEndpoint("/openapi/ingest.json", "Ingest API of the Agent");
    });
}

app.MapClientApps();

app.Run();

/// <summary>
/// Makes the entry point visible to the integration tests.
/// עברית: חושף את נקודת הכניסה לבדיקות האינטגרציה.
/// </summary>
public partial class Program;
