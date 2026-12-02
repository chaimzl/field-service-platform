using System.Collections.Concurrent;
using System.Net.Http.Json;
using FieldService.Backend.Notifications;
using FieldService.Backend.Persistence;
using FieldService.Backend.Realtime;
using FieldService.Domain;
using FieldService.IngestContract;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Http.Connections;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.AspNetCore.SignalR.Client;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;
using Microsoft.Extensions.Logging.Abstractions;
using StoredSubscription = FieldService.Backend.Persistence.PushSubscription;

namespace FieldService.Backend.Tests.Support;

[CollectionDefinition(Name)]
public sealed class BackendCollection : ICollectionFixture<BackendFactory>
{
    public const string Name = "Backend";
}

public sealed record TestUser(int Id, string UserName, UserRole Role);

/// <summary>
/// Runs the real Backend in memory for the tests: the real pipeline, the real SQL Server engine
/// (a LocalDB file of its own, deleted at the end) and the real hub. Three things are replaced:
/// the clock (so a test can jump forward), the Web Push sender (so a test can see what would have
/// been sent), and the push worker's timer (a test runs a delivery round when it wants one).
/// One Backend serves all the test classes; every test creates its own users and events.
///
/// עברית: מריץ את ה-Backend האמיתי בזיכרון עבור הבדיקות: ה-pipeline האמיתי, מנוע SQL Server האמיתי
/// (קובץ LocalDB משלו, שנמחק בסוף) וה-hub האמיתי. שלושה דברים מוחלפים:
/// השעון (כדי שבדיקה תוכל לקפוץ קדימה), שולח ה-Push (כדי שבדיקה תראה מה היה נשלח),
/// והטיימר של ה-worker של ה-Push (בדיקה מריצה סבב מסירה כשהיא רוצה).
/// Backend אחד משרת את כל מחלקות הבדיקה; כל בדיקה יוצרת משתמשים ואירועים משלה.
/// </summary>
public sealed class BackendFactory : WebApplicationFactory<Program>, IAsyncLifetime
{
    public const string AgentKey = "test-agent-key";
    public const string Password = "test-password";

    private static readonly string ClientsFolder = Path.Combine(ServerFolder(), ".data", "test-clients");

    private static readonly Dictionary<string, string?> Settings = new()
    {
        ["Clients:Folder"] = ClientsFolder,
        ["Database:File"] = Path.Combine(ServerFolder(), ".data", "backend-tests.mdf"),
        ["Database:Name"] = "FieldService_BackendTests",
        ["Database:MigrateOnStartup"] = "true",
        ["Ingest:AgentKey"] = AgentKey,
    };

    /// <summary>
    /// The tests call the Backend over HTTPS, as every real caller does.
    /// עברית: הבדיקות קוראות ל-Backend ב-HTTPS, כמו כל מי שקורא לו באמת.
    /// </summary>
    public static readonly Uri Address = new("https://localhost");

    public BackendFactory() => ClientOptions.BaseAddress = Address;

    public TestClock Clock { get; } = new();

    public FakePushSender Push { get; } = new();

    protected override void ConfigureWebHost(IWebHostBuilder builder)
    {
        builder.UseEnvironment("Testing");
        builder.ConfigureAppConfiguration((_, configuration) => configuration.AddInMemoryCollection(Settings));
        builder.ConfigureServices(services =>
        {
            services.RemoveAll<TimeProvider>();
            services.AddSingleton<TimeProvider>(Clock);
            services.RemoveAll<IWebPushSender>();
            services.AddSingleton<IWebPushSender>(Push);
            services.Remove(services.Single(service => service.ImplementationType == typeof(PushDeliveryWorker)));
        });
    }

    public async Task InitializeAsync()
    {
        // A database left behind by a run that was stopped in the middle is deleted first.
        // עברית: מסד שנשאר מריצה שנעצרה באמצע נמחק קודם.
        var configuration = new ConfigurationBuilder().AddInMemoryCollection(Settings).Build();
        var options = new DbContextOptionsBuilder<BackendDbContext>()
            .UseSqlServer(LocalDatabase.ConnectionString(configuration, ServerFolder()))
            .Options;
        await using (var db = new BackendDbContext(options))
        {
            await db.Database.EnsureDeletedAsync();
        }

        CreateClientApps();

        // Starts the Backend, which creates the database through its migrations.
        // עברית: מפעיל את ה-Backend, שיוצר את המסד דרך ה-migrations שלו.
        _ = Services;
    }

    async Task IAsyncLifetime.DisposeAsync()
    {
        await using (var scope = Services.CreateAsyncScope())
        {
            await scope.ServiceProvider.GetRequiredService<BackendDbContext>().Database.EnsureDeletedAsync();
        }

        Directory.Delete(ClientsFolder, recursive: true);
        await DisposeAsync();
    }

    /// <summary>
    /// A small stand-in for the output of `npm run build`: a page and one file for each client app.
    /// עברית: תחליף קטן לתוצר של npm run build: דף וקובץ אחד לכל אפליקציית לקוח.
    /// </summary>
    private static void CreateClientApps()
    {
        foreach (var app in new[] { "dispatcher-web", "technician-pwa" })
        {
            var folder = Path.Combine(ClientsFolder, app, "browser");
            Directory.CreateDirectory(folder);
            File.WriteAllText(Path.Combine(folder, "index.html"), $"<!doctype html><title>{app}</title>");
            File.WriteAllText(Path.Combine(folder, "main.js"), "// test");
        }
    }

    // ── test data · נתוני בדיקה ────────────────────────────────────────────────────────────

    public async Task<TestUser> AddUserAsync(UserRole role)
    {
        await using var scope = Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<BackendDbContext>();
        var passwords = scope.ServiceProvider.GetRequiredService<IPasswordHasher<User>>();

        var userName = $"{role}-{Guid.NewGuid():N}"[..20].ToLowerInvariant();
        var user = new User(userName, $"Test {userName}", role);
        user.SetPasswordHash(passwords.HashPassword(user, Password));
        db.Users.Add(user);
        await db.SaveChangesAsync();
        return new TestUser(user.Id, userName, role);
    }

    public async Task<SignedInClient> SignInAsync(UserRole role) =>
        await SignedInClient.SignInAsync(this, await AddUserAsync(role));

    public IncomingEventV1 NewReport(params IncomingField[] fields) =>
        new(
            MessageId: Guid.NewGuid(),
            SourceId: "test-source",
            SourceName: "Test source",
            AgentName: "Test agent",
            ExternalEventId: Guid.NewGuid().ToString("N"),
            OccurredAt: Clock.GetUtcNow(),
            ReceivedAt: Clock.GetUtcNow(),
            Title: "Pressure drop",
            Description: "Reported by a test",
            Location: new IncomingLocation("1 Test Street", 32.08, 34.78),
            Fields: fields);

    public Task<HttpResponseMessage> DeliverReportAsync(IncomingEventV1 report, string agentKey = AgentKey)
    {
        var request = new HttpRequestMessage(HttpMethod.Post, IngestRoutes.Events) { Content = JsonContent.Create(report) };
        request.Headers.Add(IngestRoutes.AgentKeyHeader, agentKey);
        return CreateClient().SendAsync(request);
    }

    /// <summary>
    /// Brings a new event into the system the way the Agent does, and returns its id.
    /// עברית: מכניס אירוע חדש למערכת כמו שה-Agent עושה, ומחזיר את המזהה שלו.
    /// </summary>
    public async Task<string> ReportEventAsync(params IncomingField[] fields)
    {
        var response = await DeliverReportAsync(NewReport(fields));
        response.EnsureSuccessStatusCode();
        return (await response.Content.ReadFromJsonAsync<IncomingEventResult>())!.EventId;
    }

    // ── push · התראות Push ─────────────────────────────────────────────────────────────────

    /// <summary>
    /// Does what the push worker does on its timer, until nothing is due.
    /// עברית: עושה מה שה-worker של ה-Push עושה לפי הטיימר שלו, עד שלא נשאר דבר שממתין.
    /// </summary>
    public async Task DeliverDuePushAsync()
    {
        var worker = new PushDeliveryWorker(Services.GetRequiredService<IServiceScopeFactory>(), Clock, NullLogger<PushDeliveryWorker>.Instance);
        while (true)
        {
            await using var scope = Services.CreateAsyncScope();
            var db = scope.ServiceProvider.GetRequiredService<BackendDbContext>();
            var now = Clock.GetUtcNow();
            if (!await db.Notifications.AnyAsync(notification => notification.PushDueAt != null && notification.PushDueAt <= now))
            {
                return;
            }

            await worker.DeliverDueAsync(db, Push, CancellationToken.None);
        }
    }

    // ── hub · זמן אמת ──────────────────────────────────────────────────────────────────────

    /// <summary>
    /// Opens a real hub connection with the client's session cookie, and waits until the server counts it.
    /// עברית: פותח חיבור (connection) אמיתי ל-hub עם ה-cookie של הסשן של הלקוח, ומחכה עד שהשרת סופר אותו.
    /// </summary>
    public async Task<HubListener> ConnectToHubAsync(SignedInClient client)
    {
        var connection = new HubConnectionBuilder()
            .WithUrl(new Uri(Address, $"{client.Prefix}{EventsHub.Path}"), options =>
            {
                options.HttpMessageHandlerFactory = _ => Server.CreateHandler();
                options.Transports = HttpTransportType.LongPolling;
                options.Headers["Cookie"] = client.CookieHeader;
            })
            .Build();

        var listener = new HubListener(connection);
        await connection.StartAsync();

        var presence = Services.GetRequiredService<Presence>();
        await Wait.UntilAsync(() => presence.IsConnected(client.User.Id), "the hub connection to be counted");
        return listener;
    }

    private static string ServerFolder()
    {
        var folder = new DirectoryInfo(AppContext.BaseDirectory);
        while (folder is not null && !File.Exists(Path.Combine(folder.FullName, "FieldService.slnx")))
        {
            folder = folder.Parent;
        }

        return folder?.FullName ?? throw new InvalidOperationException("FieldService.slnx was not found above the test folder");
    }
}

/// <summary>
/// The real time plus an offset the test controls: `Advance` jumps forward without waiting.
/// עברית: הזמן האמיתי ועוד היסט שהבדיקה שולטת בו: Advance קופץ קדימה בלי לחכות.
/// </summary>
public sealed class TestClock : TimeProvider
{
    private TimeSpan _offset = TimeSpan.Zero;

    public override DateTimeOffset GetUtcNow() => DateTimeOffset.UtcNow + _offset;

    public void Advance(TimeSpan by) => _offset += by;
}

/// <summary>
/// Stands in for the browsers' push services and remembers what was sent to each endpoint.
/// עברית: עומד במקום שירותי ה-Push של הדפדפנים וזוכר מה נשלח לכל endpoint.
/// </summary>
public sealed class FakePushSender : IWebPushSender
{
    private readonly ConcurrentQueue<(string Endpoint, string Payload)> _sent = new();
    private readonly ConcurrentDictionary<string, bool> _gone = new();

    /// <summary>
    /// From now on this endpoint answers that the subscription no longer exists.
    /// עברית: מעכשיו ה-endpoint הזה עונה שהמנוי כבר לא קיים.
    /// </summary>
    public void MarkGone(string endpoint) => _gone[endpoint] = true;

    public IReadOnlyList<string> PayloadsFor(string endpoint) =>
        [.. _sent.Where(sent => sent.Endpoint == endpoint).Select(sent => sent.Payload)];

    public Task<PushResult> SendAsync(StoredSubscription subscription, string payload, CancellationToken cancellation)
    {
        if (_gone.ContainsKey(subscription.Endpoint))
        {
            return Task.FromResult(PushResult.Gone);
        }

        _sent.Enqueue((subscription.Endpoint, payload));
        return Task.FromResult(PushResult.Sent);
    }
}

public static class Wait
{
    public static async Task UntilAsync(Func<bool> condition, string what)
    {
        var deadline = DateTime.UtcNow.AddSeconds(10);
        while (!condition())
        {
            if (DateTime.UtcNow > deadline)
            {
                throw new TimeoutException($"Timed out waiting for {what}");
            }

            await Task.Delay(25);
        }
    }
}
