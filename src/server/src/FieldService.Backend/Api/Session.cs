using System.Security.Claims;
using System.Security.Cryptography;
using System.Text;
using FieldService.Backend.Application;
using FieldService.Domain;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Authentication.Cookies;

namespace FieldService.Backend.Api;

/// <summary>
/// The signed-in session: a cookie the browser keeps and scripts cannot read.
///
/// Both clients are served from one origin, the console under `/dispatcher` and the technician app
/// under `/technician`, and each calls the API under its own prefix. The server removes the prefix
/// (`UsePathBase` in Program.cs) and limits the cookies to it. So one browser can hold a dispatcher
/// session and a technician session side by side, and neither client ever sends the other's cookie.
/// The prefix decides only which cookie arrives; what a user may do is decided by their role.
///
/// עברית: הסשן (session) של המשתמש המחובר: cookie שהדפדפן שומר וסקריפטים לא יכולים לקרוא.
///
/// שני הלקוחות מוגשים מאותו origin, הקונסולה תחת /dispatcher ואפליקציית הטכנאי תחת /technician,
/// וכל אחד קורא ל-API תחת הקידומת שלו. השרת מסיר את הקידומת (UsePathBase ב-Program.cs) ומגביל אליה
/// את ה-cookies. כך דפדפן אחד יכול להחזיק סשן של סדרן וסשן של טכנאי זה לצד זה, ואף לקוח לא שולח את
/// ה-cookie של האחר. הקידומת קובעת רק איזה cookie מגיע; מה מותר למשתמש נקבע לפי התפקיד שלו.
/// </summary>
public static class Session
{
    public const string CookieName = "fs.session";
    public const string DispatcherPrefix = "/dispatcher";
    public const string TechnicianPrefix = "/technician";
    public const string DispatcherPolicy = "Dispatcher";

    /// <summary>
    /// A working day. The session does not slide, so the cookies below expire together.
    /// עברית: יום עבודה. הסשן אינו מתחדש, כך שה-cookies שלמטה פגים יחד.
    /// </summary>
    public static readonly TimeSpan Length = TimeSpan.FromHours(12);

    public static string RoleName(UserRole role) => role == UserRole.Dispatcher ? "dispatcher" : "technician";

    /// <summary>
    /// Moves the client's prefix from the path to `PathBase`: "/technician/api/events" becomes
    /// "/api/events" under the base "/technician". A call without a prefix passes unchanged.
    /// One step for both prefixes, instead of the built-in `UsePathBase` once per prefix: in a
    /// `WebApplication` each of those chooses the endpoint again, and the first would choose it
    /// while the other prefix is still part of the path.
    ///
    /// עברית: מעביר את הקידומת של הלקוח מהנתיב ל-PathBase: "/technician/api/events" הופך ל-"/api/events"
    /// תחת הבסיס "/technician". קריאה בלי קידומת עוברת ללא שינוי.
    /// שלב אחד לשתי הקידומות, במקום UsePathBase המובנה פעם לכל קידומת: ב-WebApplication כל אחד מהם
    /// בוחר מחדש את נקודת הקצה, והראשון היה בוחר אותה כשהקידומת האחרת עדיין חלק מהנתיב.
    /// </summary>
    public static IApplicationBuilder UseClientPrefix(this IApplicationBuilder app) =>
        app.Use((http, next) =>
        {
            foreach (var prefix in new[] { DispatcherPrefix, TechnicianPrefix })
            {
                if (http.Request.Path.StartsWithSegments(prefix, out var rest))
                {
                    http.Request.PathBase = http.Request.PathBase.Add(prefix);
                    http.Request.Path = rest;
                    break;
                }
            }

            return next(http);
        });

    /// <summary>
    /// A client signs in only users of its own role. A call without a prefix (a tool, a test) is not limited.
    /// עברית: לקוח מכניס רק משתמשים בתפקיד שלו. קריאה בלי קידומת (כלי, בדיקה) אינה מוגבלת.
    /// </summary>
    public static bool ClientAccepts(HttpContext http, UserRole role)
    {
        var prefix = http.Request.PathBase.Value ?? "";
        return prefix switch
        {
            DispatcherPrefix => role == UserRole.Dispatcher,
            TechnicianPrefix => role == UserRole.Technician,
            _ => true,
        };
    }

    public static async Task StartAsync(HttpContext http, User user, DateTimeOffset now)
    {
        var identity = new ClaimsIdentity(
            [
                new Claim(ClaimTypes.NameIdentifier, user.Id.ToString()),
                new Claim(ClaimTypes.Name, user.Name),
                new Claim(ClaimTypes.Role, RoleName(user.Role)),
            ],
            CookieAuthenticationDefaults.AuthenticationScheme);

        var expires = now + Length;
        await http.SignInAsync(new ClaimsPrincipal(identity), new AuthenticationProperties { IsPersistent = true, ExpiresUtc = expires });
        Csrf.IssueToken(http, expires);
    }

    public static async Task EndAsync(HttpContext http)
    {
        await http.SignOutAsync();
        Csrf.RemoveToken(http);
    }

    public static Actor ToActor(this ClaimsPrincipal principal)
    {
        var userId = int.Parse(principal.FindFirstValue(ClaimTypes.NameIdentifier)!);
        var role = principal.IsInRole(RoleName(UserRole.Dispatcher)) ? UserRole.Dispatcher : UserRole.Technician;
        return new Actor(userId, role);
    }
}

public sealed class CurrentUser(IHttpContextAccessor http) : ICurrentUser
{
    public Actor Actor => http.HttpContext!.User.ToActor();
}

/// <summary>
/// Protection against cross-site request forgery, needed because a cookie is sent by the browser
/// on its own. Two layers:
/// the session cookie is `SameSite=Strict`, so the browser does not attach it to a request that
/// another site started; and every call that changes something must repeat, in a header, the value
/// of the `XSRF-TOKEN` cookie. Another site cannot read that cookie, so it cannot build the header.
/// Angular's HttpClient does this on its own for these exact names.
///
/// עברית: הגנה מפני זיוף בקשות בין אתרים (CSRF), שנדרשת כי cookie נשלח על ידי הדפדפן מעצמו. שתי שכבות:
/// ה-cookie של הסשן הוא SameSite=Strict, כך שהדפדפן לא מצרף אותו לבקשה שאתר אחר יזם; וכל קריאה שמשנה
/// משהו חייבת לחזור, ב-header, על הערך של ה-cookie בשם XSRF-TOKEN. אתר אחר לא יכול לקרוא את ה-cookie הזה,
/// ולכן לא יכול לבנות את ה-header. ה-HttpClient של Angular עושה זאת מעצמו בדיוק עבור השמות האלה.
/// </summary>
public static class Csrf
{
    public const string CookieName = "XSRF-TOKEN";
    public const string HeaderName = "X-XSRF-TOKEN";

    public static void IssueToken(HttpContext http, DateTimeOffset expires)
    {
        var token = Convert.ToHexString(RandomNumberGenerator.GetBytes(32));
        http.Response.Cookies.Append(CookieName, token, CookieOptionsFor(http, expires));
    }

    public static void RemoveToken(HttpContext http) =>
        http.Response.Cookies.Delete(CookieName, CookieOptionsFor(http, expires: null));

    public static IApplicationBuilder UseCsrfProtection(this IApplicationBuilder app) =>
        app.Use(async (http, next) =>
        {
            var changesSomething = !HttpMethods.IsGet(http.Request.Method) && !HttpMethods.IsHead(http.Request.Method);
            var hasSession = http.User.Identity?.IsAuthenticated == true;
            if (changesSomething && hasSession && http.Request.Path.StartsWithSegments(ApiRoutes.Prefix) && !HasValidToken(http))
            {
                throw ProblemException.Forbidden($"Missing or wrong {HeaderName} header");
            }

            await next(http);
        });

    private static bool HasValidToken(HttpContext http)
    {
        var cookie = http.Request.Cookies[CookieName];
        var header = http.Request.Headers[HeaderName].ToString();
        return !string.IsNullOrEmpty(cookie)
            && CryptographicOperations.FixedTimeEquals(Encoding.UTF8.GetBytes(cookie), Encoding.UTF8.GetBytes(header));
    }

    /// <summary>
    /// Readable by the client's scripts (not `HttpOnly`), and limited to the client's prefix like the session cookie.
    /// עברית: קריא לסקריפטים של הלקוח (לא HttpOnly), ומוגבל לקידומת של הלקוח כמו ה-cookie של הסשן.
    /// </summary>
    private static CookieOptions CookieOptionsFor(HttpContext http, DateTimeOffset? expires) =>
        new()
        {
            Path = http.Request.PathBase.HasValue ? http.Request.PathBase.Value : "/",
            HttpOnly = false,
            SameSite = SameSiteMode.Strict,
            Secure = http.Request.IsHttps,
            Expires = expires,
        };
}
