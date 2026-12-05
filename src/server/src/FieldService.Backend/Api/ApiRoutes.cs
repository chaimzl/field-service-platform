using FieldService.Backend.Application;
using FieldService.Backend.Notifications;
using FieldService.Backend.Persistence;
using FieldService.Domain;
using FieldService.IngestContract;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace FieldService.Backend.Api;

/// <summary>
/// The REST API of both clients. It is also the source of contract/openapi.json (see ApiDocument). Each endpoint only
/// translates: ids and bodies in, a call to an application service, a body out.
/// The rules are in the domain and in the application services, not here.
///
/// עברית: ה-REST API של שני הלקוחות. הוא גם המקור של contract/openapi.json (ראו ApiDocument). כל נקודת קצה רק מתרגמת:
/// מזהים וגופים פנימה, קריאה לשירות אפליקציה, גוף החוצה.
/// הכללים נמצאים בדומיין ובשירותי האפליקציה, לא כאן.
/// </summary>
public static class ApiRoutes
{
    public const string Prefix = "/api";

    public static void MapApi(this WebApplication app)
    {
        var api = app.MapGroup(Prefix).RequireAuthorization();

        // The tag names the client service, the endpoint name names its method (contract/openapi.json).
        // עברית: ה-tag קובע את שם השירות בלקוח, ושם נקודת הקצה קובע את שם המתודה (contract/openapi.json).
        MapAuth(api.MapGroup("").WithTags("auth"));
        MapEvents(api.MapGroup("").WithTags("events"));
        MapMessages(api.MapGroup("").WithTags("messages"));
        MapTechnicians(api.MapGroup("").WithTags("technicians"));
        MapAssignmentRequests(api.MapGroup("").WithTags("assignment-requests"));
        MapNotifications(api.MapGroup("").WithTags("notifications"));
        MapPush(api.MapGroup("").WithTags("push"));
    }

    // ── auth · כניסה ───────────────────────────────────────────────────────────────────

    private static void MapAuth(RouteGroupBuilder api)
    {
        api.MapPost("/auth/login", async (LoginRequest request, HttpContext http, BackendDbContext db, IPasswordHasher<User> passwords, TimeProvider clock) =>
        {
            var userName = request.Username?.Trim().ToLowerInvariant();
            var user = await db.Users.SingleOrDefaultAsync(candidate => candidate.UserName == userName);
            var passwordMatches = user is not null
                && passwords.VerifyHashedPassword(user, user.PasswordHash, request.Password ?? "") != PasswordVerificationResult.Failed;
            if (!passwordMatches)
            {
                throw new ProblemException(ProblemCode.InvalidCredentials, "Wrong user name or password");
            }

            if (!Session.ClientAccepts(http, user!.Role))
            {
                throw ProblemException.Forbidden("This app is for users of the other role");
            }

            await Session.StartAsync(http, user, clock.GetUtcNow());
            return ApiMapper.ToDto(user);
        }).AllowAnonymous().WithName("login");

        api.MapPost("/auth/logout", async (HttpContext http) =>
        {
            await Session.EndAsync(http);
            return TypedResults.NoContent();
        }).AllowAnonymous().WithName("logout");

        api.MapGet("/auth/me", async (ICurrentUser currentUser, UserDirectory users) =>
            ApiMapper.ToDto(await users.FindAsync(currentUser.Actor.UserId)
                ?? throw new ProblemException(ProblemCode.InvalidCredentials, "Sign in again")))
            .WithName("getCurrentUser");
    }

    // ── events · אירועים ──────────────────────────────────────────────────────────────────

    private static void MapEvents(RouteGroupBuilder api)
    {
        api.MapGet("/events", async (string? state, EventQueries queries, ApiMapper mapper) =>
            await mapper.ToDtosAsync(await queries.ListAsync(closed: state == "closed")))
            .WithName("listEvents");

        api.MapGet("/events/unassigned", async (EventQueries queries, ApiMapper mapper) =>
            await mapper.ToDtosAsync(await queries.ListUnassignedAsync()))
            .WithName("listUnassignedEvents");

        api.MapGet("/events/{eventId}", async (string eventId, EventQueries queries, ApiMapper mapper) =>
            await mapper.ToDetailsAsync(await queries.GetAsync(EventNumber(eventId))))
            .WithName("getEvent");

        api.MapPost("/events/{eventId}/assign", async (string eventId, AssignRequest request, EventCommands commands, ApiMapper mapper) =>
            await mapper.ToDtoAsync(await commands.AssignAsync(EventNumber(eventId), UserNumber(request.TechnicianId), request.ExpectedVersion)))
            .RequireAuthorization(Session.DispatcherPolicy)
            .WithName("assignEvent");

        api.MapPost("/events/{eventId}/transfer", async (string eventId, TransferRequest request, EventCommands commands, ApiMapper mapper) =>
            await mapper.ToDtoAsync(await commands.TransferAsync(EventNumber(eventId), UserNumber(request.TechnicianId), request.ExpectedVersion, request.Note)))
            .RequireAuthorization(Session.DispatcherPolicy)
            .WithName("transferEvent");

        api.MapPost("/events/{eventId}/transition", (
            string eventId,
            TransitionRequest request,
            [FromHeader(Name = IdempotentCommands.HeaderName)] string? idempotencyKey,
            IdempotentCommands idempotent,
            EventCommands commands,
            ApiMapper mapper) =>
            idempotent.RunAsync(idempotencyKey, async () =>
                await mapper.ToDtoAsync(await commands.ChangeStatusAsync(EventNumber(eventId), request.To, request.Note, request.ExpectedVersion, request.ExpectedAssignment))))
            .WithName("transitionEvent");

        api.MapPut("/events/{eventId}/priority", async (string eventId, SetPriorityRequest request, EventCommands commands, ApiMapper mapper) =>
            await mapper.ToDtoAsync(await commands.SetPriorityAsync(EventNumber(eventId), request.Priority)))
            .RequireAuthorization(Session.DispatcherPolicy)
            .WithName("setEventPriority");

        api.MapPost("/events/{eventId}/acknowledge", async (string eventId, EventCommands commands) =>
        {
            await commands.AcknowledgeAsync(EventNumber(eventId));
            return TypedResults.NoContent();
        }).WithName("acknowledgeEvent");
    }

    // ── messages · הודעות ────────────────────────────────────────────────────────────────

    private static void MapMessages(RouteGroupBuilder api)
    {
        api.MapPost("/events/{eventId}/messages", async (
            string eventId,
            SendMessageRequest request,
            [FromHeader(Name = IdempotentCommands.HeaderName)] string? idempotencyKey,
            IdempotentCommands idempotent,
            EventCommands commands,
            ApiMapper mapper) =>
        {
            var message = await idempotent.RunAsync(idempotencyKey, async () =>
            {
                var (_, sent) = await commands.SendMessageAsync(EventNumber(eventId), request.Text);
                return await mapper.ToDtoAsync(sent);
            });
            return Results.Json(message, statusCode: StatusCodes.Status201Created);
        }).Produces<MessageDto>(StatusCodes.Status201Created).WithName("sendMessage");

        api.MapPost("/events/{eventId}/messages/read", async (string eventId, EventCommands commands) =>
        {
            await commands.MarkMessagesReadAsync(EventNumber(eventId));
            return TypedResults.NoContent();
        }).WithName("markMessagesRead");
    }

    // ── technicians · טכנאים ─────────────────────────────────────────────────────────────

    private static void MapTechnicians(RouteGroupBuilder api)
    {
        api.MapGet("/technicians", async (EventQueries queries) =>
            (await queries.ListTechniciansAsync()).Select(ApiMapper.ToDto))
            .RequireAuthorization(Session.DispatcherPolicy)
            .WithName("listTechnicians");
    }

    // ── assignment requests · בקשות הקצאה ─────────────────────────────────────────────────────

    private static void MapAssignmentRequests(RouteGroupBuilder api)
    {
        api.MapGet("/assignment-requests", async (AssignmentRequests requests, ApiMapper mapper) =>
            await mapper.ToDtosAsync(await requests.ListAsync()))
            .WithName("listAssignmentRequests");

        api.MapPost("/events/{eventId}/assignment-requests", async (string eventId, CreateAssignmentRequest? request, AssignmentRequests requests, ApiMapper mapper) =>
        {
            var created = await requests.CreateAsync(EventNumber(eventId), request?.Note);
            return Results.Json((await mapper.ToDtosAsync([created]))[0], statusCode: StatusCodes.Status201Created);
        }).Produces<AssignmentRequestDto>(StatusCodes.Status201Created).WithName("requestAssignment");

        api.MapDelete("/assignment-requests/{requestId}", async (string requestId, AssignmentRequests requests) =>
        {
            await requests.WithdrawAsync(Number(requestId, "Request"));
            return TypedResults.NoContent();
        }).WithName("withdrawAssignmentRequest");

        api.MapPost("/assignment-requests/{requestId}/decision", async (string requestId, DecideAssignmentRequest request, AssignmentRequests requests, ApiMapper mapper) =>
            (await mapper.ToDtosAsync([await requests.DecideAsync(Number(requestId, "Request"), request.Approve)]))[0])
            .RequireAuthorization(Session.DispatcherPolicy)
            .WithName("decideAssignmentRequest");
    }

    // ── notifications · התראות ───────────────────────────────────────────────────────────

    private static void MapNotifications(RouteGroupBuilder api)
    {
        const int listLimit = 100;

        api.MapGet("/notifications", async (BackendDbContext db, ICurrentUser currentUser) =>
        {
            var userId = currentUser.Actor.UserId;
            var notifications = await db.Notifications.AsNoTracking()
                .Where(notification => notification.UserId == userId)
                .OrderByDescending(notification => notification.CreatedAt)
                .Take(listLimit)
                .ToListAsync();
            return notifications.Select(ApiMapper.ToDto);
        }).WithName("listNotifications");

        // The client's answer to `NotificationAvailable` has two steps, in this order: it reads the
        // notification and shows it, and only then confirms. Reading alone confirms nothing: an
        // answer that is lost on the way must still end in a Web Push.
        // עברית: לתשובה של הלקוח ל-NotificationAvailable שני שלבים, בסדר הזה: הוא קורא את ההתראה ומציג אותה,
        // ורק אז מאשר קבלה. קריאה לבדה אינה מאשרת דבר: תשובה שאבדה בדרך עדיין חייבת להסתיים בהתראת Push.
        api.MapGet("/notifications/{notificationId}", async (string notificationId, BackendDbContext db, ICurrentUser currentUser) =>
            ApiMapper.ToDto(await FindNotificationAsync(db, currentUser, notificationId, tracked: false)))
            .WithName("getNotification");

        // The server learns that the notification reached the screen, so no Web Push is needed for it.
        // עברית: השרת לומד שההתראה הגיעה למסך, ולכן לא צריך לשלוח אותה כהתראת Push.
        api.MapPost("/notifications/{notificationId}/received", async (string notificationId, BackendDbContext db, ICurrentUser currentUser, TimeProvider clock) =>
        {
            var notification = await FindNotificationAsync(db, currentUser, notificationId, tracked: true);
            notification.ReceivedAt ??= clock.GetUtcNow();
            await db.SaveChangesAsync();
            return TypedResults.NoContent();
        }).WithName("confirmNotificationReceived");

        api.MapPost("/notifications/read", async (MarkNotificationsReadRequest request, BackendDbContext db, ICurrentUser currentUser, TimeProvider clock) =>
        {
            var userId = currentUser.Actor.UserId;
            var ids = (request.Ids ?? []).Select(id => int.TryParse(id, out var number) ? number : 0).ToList();
            var now = clock.GetUtcNow();

            await db.Notifications
                .Where(notification => notification.UserId == userId && notification.ReadAt == null && (request.All || ids.Contains(notification.Id)))
                .ExecuteUpdateAsync(update => update.SetProperty(notification => notification.ReadAt, now));
            return TypedResults.NoContent();
        }).WithName("markNotificationsRead");
    }

    // ── push · מנויי Push ────────────────────────────────────────────────────────────────────

    private static void MapPush(RouteGroupBuilder api)
    {
        api.MapGet("/push/public-key", (VapidKeys keys) => new PushPublicKeyDto(keys.PublicKey)).WithName("getPushPublicKey");

        // One record per browser: a browser that another user registered before now belongs to this user.
        // עברית: רשומה אחת לכל דפדפן: דפדפן שמשתמש אחר רשם קודם שייך עכשיו למשתמש הזה.
        api.MapPut("/push/subscriptions", async (PushSubscriptionRequest request, BackendDbContext db, ICurrentUser currentUser) =>
        {
            if (string.IsNullOrWhiteSpace(request.Endpoint) || string.IsNullOrWhiteSpace(request.Keys?.P256dh) || string.IsNullOrWhiteSpace(request.Keys.Auth))
            {
                throw new ProblemException(ProblemCode.ValidationFailed, "endpoint and keys are required");
            }

            await db.PushSubscriptions.Where(subscription => subscription.Endpoint == request.Endpoint).ExecuteDeleteAsync();
            db.PushSubscriptions.Add(new PushSubscription
            {
                UserId = currentUser.Actor.UserId,
                Endpoint = request.Endpoint,
                P256dh = request.Keys.P256dh,
                Auth = request.Keys.Auth,
                DeviceName = request.DeviceName,
            });
            await db.SaveChangesAsync();
            return TypedResults.NoContent();
        }).WithName("savePushSubscription");

        api.MapPost("/push/subscriptions/remove", async (RemovePushSubscriptionRequest request, BackendDbContext db, ICurrentUser currentUser) =>
        {
            var userId = currentUser.Actor.UserId;
            await db.PushSubscriptions
                .Where(subscription => subscription.Endpoint == request.Endpoint && subscription.UserId == userId)
                .ExecuteDeleteAsync();
            return TypedResults.NoContent();
        }).WithName("removePushSubscription");
    }

    // ── ingest · קליטה מה-Agent ────────────────────────────────────────────────────────────

    /// <summary>
    /// The entry of events into the system: the Agent delivers every report it accepted from a source.
    /// It is not part of the clients' API. It is protected by a secret that only the Agent knows.
    /// עברית: הכניסה של אירועים למערכת: ה-Agent מוסר כל דיווח שקיבל ממקור (source).
    /// זה לא חלק מה-API של הלקוחות. הוא מוגן בסוד שרק ה-Agent מכיר.
    /// </summary>
    public static void MapIngest(this WebApplication app)
    {
        app.MapPost(IngestRoutes.Events, async (
            IncomingEventV1 report,
            [FromHeader(Name = IngestRoutes.AgentKeyHeader)] string? agentKey,
            IConfiguration configuration,
            IncomingEvents incoming) =>
        {
            if (!SecretsMatch(agentKey, configuration["Ingest:AgentKey"]))
            {
                throw new ProblemException(ProblemCode.InvalidCredentials, "Unknown agent");
            }

            if (string.IsNullOrWhiteSpace(report.Title) || string.IsNullOrWhiteSpace(report.Location?.Address) || string.IsNullOrWhiteSpace(report.ExternalEventId))
            {
                throw new ProblemException(ProblemCode.ValidationFailed, "title, location.address and externalEventId are required");
            }

            return await incoming.RegisterAsync(report);
        });
    }

    private static bool SecretsMatch(string? given, string? expected) =>
        !string.IsNullOrEmpty(given)
        && !string.IsNullOrEmpty(expected)
        && System.Security.Cryptography.CryptographicOperations.FixedTimeEquals(
            System.Text.Encoding.UTF8.GetBytes(given),
            System.Text.Encoding.UTF8.GetBytes(expected));

    // ── ids · מזהים ────────────────────────────────────────────────────────────────────

    private static int EventNumber(string eventId) =>
        EventIds.TryParse(eventId, out var number) ? number : throw ProblemException.NotFound("Event");

    private static int UserNumber(string? userId) => Number(userId, "Technician");

    private static int Number(string? id, string what) =>
        int.TryParse(id, out var number) ? number : throw ProblemException.NotFound(what);

    /// <summary>
    /// A notification of the signed-in user. Another user's notification is reported as "not found".
    /// עברית: התראה של המשתמש המחובר. התראה של משתמש אחר מדווחת כ"לא נמצא".
    /// </summary>
    private static async Task<Notification> FindNotificationAsync(BackendDbContext db, ICurrentUser currentUser, string notificationId, bool tracked)
    {
        var id = Number(notificationId, "Notification");
        var userId = currentUser.Actor.UserId;
        var notifications = tracked ? db.Notifications : db.Notifications.AsNoTracking();
        return await notifications.FirstOrDefaultAsync(candidate => candidate.Id == id && candidate.UserId == userId)
            ?? throw ProblemException.NotFound("Notification");
    }
}
