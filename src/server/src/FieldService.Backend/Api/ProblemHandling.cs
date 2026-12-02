using System.Text.Json;
using FieldService.Domain;
using Microsoft.EntityFrameworkCore;

namespace FieldService.Backend.Api;

/// <summary>
/// Turns every rejected request into an RFC 7807 answer with a stable `code`, as the contract promises.
/// The client shows a Hebrew message by the code; `title` is for developers.
/// עברית: הופך כל בקשה שנדחתה (problem) לתשובת RFC 7807 עם code יציב, כפי שהחוזה מבטיח.
/// הלקוח מציג הודעה בעברית לפי ה-code; ה-title מיועד למפתחים.
/// </summary>
public static class ProblemHandling
{
    public static IApplicationBuilder UseProblemHandling(this IApplicationBuilder app) =>
        app.Use(async (http, next) =>
        {
            try
            {
                await next(http);
            }
            catch (ProblemException problem)
            {
                await WriteAsync(http, StatusOf(problem.Code), problem.Code, problem.Message, problem.CurrentVersion);
            }
            catch (DbUpdateConcurrencyException)
            {
                // The same event was changed twice in a row while this command was running.
                // עברית: אותו אירוע שונה פעמיים ברצף בזמן שהפקודה הזו רצה.
                await WriteAsync(http, StatusCodes.Status409Conflict, ProblemCode.VersionConflict, "The event changed while you were working on it");
            }
            catch (BadHttpRequestException badRequest)
            {
                await WriteAsync(http, StatusCodes.Status400BadRequest, ProblemCode.ValidationFailed, badRequest.Message);
            }
        });

    public static Task WriteAsync(HttpContext http, int status, ProblemCode code, string title, int? currentVersion = null)
    {
        http.Response.StatusCode = status;
        http.Response.ContentType = "application/problem+json";
        return http.Response.WriteAsync(JsonSerializer.Serialize(new Dictionary<string, object?>
        {
            ["title"] = title,
            ["status"] = status,
            ["code"] = JsonNamingPolicy.SnakeCaseLower.ConvertName(code.ToString()),
            ["currentVersion"] = currentVersion,
        }.Where(entry => entry.Value is not null).ToDictionary()));
    }

    private static int StatusOf(ProblemCode code) =>
        code switch
        {
            ProblemCode.InvalidCredentials => StatusCodes.Status401Unauthorized,
            ProblemCode.Forbidden => StatusCodes.Status403Forbidden,
            ProblemCode.NotFound => StatusCodes.Status404NotFound,
            ProblemCode.ValidationFailed => StatusCodes.Status400BadRequest,
            _ => StatusCodes.Status409Conflict,
        };
}
