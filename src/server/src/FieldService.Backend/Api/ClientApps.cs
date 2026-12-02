using Microsoft.AspNetCore.StaticFiles;

namespace FieldService.Backend.Api;

/// <summary>
/// Serves the two built client apps from the same origin as the API: the console under
/// `/dispatcher/` and the technician app under `/technician/`. One origin is what lets the session
/// be a cookie, and it is how the system is deployed; in development the Angular dev servers do
/// this job instead and only forward the API calls here.
/// The files are the output of `npm run build`. When they are missing, these addresses answer 404.
///
/// עברית: מגיש את שתי אפליקציות הלקוח הבנויות מאותו origin של ה-API: הקונסולה תחת /dispatcher/
/// ואפליקציית הטכנאי תחת /technician/. origin אחד הוא מה שמאפשר לסשן להיות cookie, וכך המערכת נפרסת;
/// בפיתוח שרתי הפיתוח של Angular עושים את העבודה הזו במקומו ורק מעבירים לכאן את קריאות ה-API.
/// הקבצים הם התוצר של npm run build. כשהם חסרים, הכתובות האלה עונות 404.
/// </summary>
public static class ClientApps
{
    private const string IndexFile = "index.html";

    /// <summary>
    /// Files the browser must ask for again every time, so a new version of the app is noticed.
    /// Every other file has a hash of its content in its name.
    /// עברית: קבצים שהדפדפן חייב לבקש מחדש בכל פעם, כדי שגרסה חדשה של האפליקציה תזוהה.
    /// לכל קובץ אחר יש hash של התוכן שלו בתוך השם.
    /// </summary>
    private static readonly string[] NeverCached = [IndexFile, "ngsw.json", "ngsw-worker.js", "manifest.webmanifest"];

    public static void MapClientApps(this WebApplication app)
    {
        var builtApps = Path.GetFullPath(app.Configuration["Clients:Folder"] ?? "../../../dist/apps", app.Environment.ContentRootPath);
        var folderOfPrefix = new Dictionary<string, string>
        {
            [Session.DispatcherPrefix] = Path.Combine(builtApps, "dispatcher-web", "browser"),
            [Session.TechnicianPrefix] = Path.Combine(builtApps, "technician-pwa", "browser"),
        };
        var contentTypes = new FileExtensionContentTypeProvider();

        // Runs only for an address that no API endpoint and no hub matched. The pattern is given
        // because the default one skips addresses that look like files, and files are served here.
        // עברית: רץ רק עבור כתובת שאף נקודת קצה של ה-API ואף hub לא התאימו לה. התבנית ניתנת במפורש
        // כי ברירת המחדל מדלגת על כתובות שנראות כמו קבצים, וכאן מוגשים קבצים.
        app.MapFallback("{*path}", async http =>
        {
            var request = http.Request;
            var isPageOrFile = HttpMethods.IsGet(request.Method)
                && !request.Path.StartsWithSegments(ApiRoutes.Prefix)
                && !request.Path.StartsWithSegments("/hubs");

            if (!isPageOrFile
                || !folderOfPrefix.TryGetValue(request.PathBase.Value ?? "", out var folder)
                || FileFor(folder, request.Path.Value ?? "") is not { } file)
            {
                http.Response.StatusCode = StatusCodes.Status404NotFound;
                return;
            }

            if (NeverCached.Contains(Path.GetFileName(file)))
            {
                http.Response.Headers.CacheControl = "no-cache";
            }

            contentTypes.TryGetContentType(file, out var contentType);
            await Results.File(file, contentType ?? "application/octet-stream").ExecuteAsync(http);
        });
    }

    /// <summary>
    /// The file to send for an address inside one client app, or null when there is none.
    /// An address without a file extension is a screen of the app: the app's page is sent and its
    /// router shows the screen.
    /// עברית: הקובץ שיש לשלוח עבור כתובת בתוך אפליקציית לקוח אחת, או null כשאין כזה.
    /// כתובת בלי סיומת קובץ היא מסך של האפליקציה: נשלח הדף של האפליקציה, וה-router שלה מציג את המסך.
    /// </summary>
    private static string? FileFor(string folder, string path)
    {
        var file = Path.GetFullPath(Path.Combine(folder, path.TrimStart('/')));
        var isInsideFolder = file.StartsWith(folder + Path.DirectorySeparatorChar, StringComparison.OrdinalIgnoreCase);
        if (isInsideFolder && File.Exists(file))
        {
            return file;
        }

        var page = Path.Combine(folder, IndexFile);
        return !Path.HasExtension(path) && File.Exists(page) ? page : null;
    }
}
