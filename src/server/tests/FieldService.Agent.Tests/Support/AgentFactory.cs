using System.Collections.Concurrent;
using System.Net;
using System.Net.Http.Json;
using FieldService.Agent.Backend;
using FieldService.Agent.Ingress;
using FieldService.Agent.Ingress.Adapters;
using FieldService.Agent.Outbox;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;
using Microsoft.Extensions.Logging.Abstractions;

namespace FieldService.Agent.Tests.Support;

[CollectionDefinition(Name)]
public sealed class AgentCollection : ICollectionFixture<AgentFactory>
{
    public const string Name = "Agent";
}

/// <summary>
/// Runs the real Agent in memory for the tests: the real ingress, the real outbox on the real SQL
/// Server engine (a LocalDB file of its own, deleted at the end). Three things are replaced:
/// the Backend (a stand-in the test controls: up, down, or refusing), the clock (so a test can
/// jump over the wait between attempts), and the forwarder's timer (a test runs a round when it wants one).
///
/// עברית: מריץ את ה-Agent האמיתי בזיכרון עבור הבדיקות: ה-ingress האמיתי, וה-outbox האמיתי על מנוע
/// SQL Server האמיתי (קובץ LocalDB משלו, שנמחק בסוף). שלושה דברים מוחלפים:
/// ה-Backend (תחליף שהבדיקה שולטת בו: למעלה, למטה, או מסרב), השעון (כדי שבדיקה תוכל לדלג על
/// ההמתנה בין ניסיונות), והטיימר של ה-forwarder (בדיקה מריצה סבב כשהיא רוצה).
/// </summary>
public sealed class AgentFactory : WebApplicationFactory<Program>, IAsyncLifetime
{
    public const string SourceId = "test-sensors";
    public const string SourceKey = "test-source-key";
    public const string OtherSourceKey = "test-other-source-key";
    public const string ScadaSourceId = "test-scada";
    public const string ScadaKey = "test-scada-key";
    public const string AgentKey = "test-agent-key";
    public const string AgentName = "Test agent";

    private static readonly Dictionary<string, string?> Settings = new()
    {
        ["Database:File"] = Path.Combine(ServerFolder(), ".data", "agent-tests.mdf"),
        ["Database:Name"] = "FieldService_AgentTests",
        ["Database:MigrateOnStartup"] = "true",
        ["Backend:Url"] = "https://backend.test",
        ["Backend:Key"] = AgentKey,
        ["Agent:Name"] = AgentName,
        ["Agent:Sources:0:Id"] = SourceId,
        ["Agent:Sources:0:Name"] = "Test sensors",
        ["Agent:Sources:0:ApiKey"] = SourceKey,
        ["Agent:Sources:1:Id"] = "test-call-center",
        ["Agent:Sources:1:Name"] = "Test call center",
        ["Agent:Sources:1:ApiKey"] = OtherSourceKey,
        ["Agent:Sources:2:Id"] = ScadaSourceId,
        ["Agent:Sources:2:Name"] = "Test SCADA",
        ["Agent:Sources:2:ApiKey"] = ScadaKey,
        ["Agent:Sources:2:Format"] = "scada-alarm",
    };

    public TestClock Clock { get; } = new();

    public FakeBackend Backend { get; } = new();

    protected override void ConfigureWebHost(IWebHostBuilder builder)
    {
        builder.UseEnvironment("Testing");
        builder.ConfigureAppConfiguration((_, configuration) => configuration.AddInMemoryCollection(Settings));
        builder.ConfigureServices(services =>
        {
            services.RemoveAll<TimeProvider>();
            services.AddSingleton<TimeProvider>(Clock);
            services.Remove(services.Single(service => service.ImplementationType == typeof(OutboxForwarder)));
            services.AddHttpClient(BackendClient.HttpClientName).ConfigurePrimaryHttpMessageHandler(() => Backend);
        });
    }

    public async Task InitializeAsync()
    {
        // A database left behind by a run that was stopped in the middle is deleted first.
        // עברית: מסד שנשאר מריצה שנעצרה באמצע נמחק קודם.
        var configuration = new ConfigurationBuilder().AddInMemoryCollection(Settings).Build();
        var options = new DbContextOptionsBuilder<AgentDbContext>()
            .UseSqlServer(AgentDbContext.ConnectionString(configuration, ServerFolder()))
            .Options;
        await using (var db = new AgentDbContext(options))
        {
            await db.Database.EnsureDeletedAsync();
        }

        // Starts the Agent, which creates the database through its migrations.
        // עברית: מפעיל את ה-Agent, שיוצר את המסד דרך ה-migrations שלו.
        _ = Services;
    }

    async Task IAsyncLifetime.DisposeAsync()
    {
        await using (var scope = Services.CreateAsyncScope())
        {
            await scope.ServiceProvider.GetRequiredService<AgentDbContext>().Database.EnsureDeletedAsync();
        }

        await DisposeAsync();
    }

    /// <summary>
    /// Every test starts with an empty outbox and a Backend that is up.
    /// עברית: כל בדיקה מתחילה עם outbox ריק ועם Backend שעובד.
    /// </summary>
    public async Task ResetAsync()
    {
        await using var scope = Services.CreateAsyncScope();
        await scope.ServiceProvider.GetRequiredService<AgentDbContext>().Outbox.ExecuteDeleteAsync();
        Backend.Reset();
    }

    // ── source · מקור ──────────────────────────────────────────────────────────────────────

    public static SourceReport NewReport(string? externalEventId = null, string title = "Pressure drop") =>
        new(
            ExternalEventId: externalEventId ?? Guid.NewGuid().ToString("N"),
            Title: title,
            Description: "Reported by a test",
            Location: new ReportLocation("1 Test Street", 32.08, 34.78),
            OccurredAt: null,
            Fields: [new ReportField("Pressure", "1.2 bar", Abnormal: true)]);

    /// <summary>
    /// Reports to the Agent the way an external source does.
    /// עברית: מדווח ל-Agent כמו שמקור חיצוני עושה.
    /// </summary>
    public Task<HttpResponseMessage> ReportAsync(SourceReport report, string? sourceKey = SourceKey)
    {
        var request = new HttpRequestMessage(HttpMethod.Post, "/ingress/v1/events") { Content = JsonContent.Create(report) };
        if (sourceKey is not null)
        {
            request.Headers.Add(IngressRoutes.ApiKeyHeader, sourceKey);
        }

        return CreateClient().SendAsync(request);
    }

    /// <summary>
    /// Reports to the Agent the way a SCADA system does, through the door of its adapter.
    /// עברית: מדווח ל-Agent כמו שמערכת SCADA עושה, דרך הדלת של ה-adapter שלה.
    /// </summary>
    public Task<HttpResponseMessage> ReportScadaAlarmAsync(ScadaAlarm alarm, string sourceKey = ScadaKey)
    {
        var request = new HttpRequestMessage(HttpMethod.Post, "/ingress/v1/scada/alarms") { Content = JsonContent.Create(alarm) };
        request.Headers.Add(IngressRoutes.ApiKeyHeader, sourceKey);
        return CreateClient().SendAsync(request);
    }

    public async Task<Receipt> ReportAcceptedAsync(SourceReport report)
    {
        var response = await ReportAsync(report);
        Assert.Equal(HttpStatusCode.Accepted, response.StatusCode);
        return (await response.Content.ReadFromJsonAsync<Receipt>())!;
    }

    public Task<HttpResponseMessage> AskForReceiptAsync(Guid receiptId, string sourceKey = SourceKey)
    {
        var request = new HttpRequestMessage(HttpMethod.Get, $"/ingress/v1/receipts/{receiptId}");
        request.Headers.Add(IngressRoutes.ApiKeyHeader, sourceKey);
        return CreateClient().SendAsync(request);
    }

    // ── outbox · התור היוצא ───────────────────────────────────────────────────────────────

    /// <summary>
    /// Does what the forwarder does on its timer: one delivery round.
    /// עברית: עושה מה שה-forwarder עושה לפי הטיימר שלו: סבב מסירה אחד.
    /// </summary>
    public async Task ForwardDueAsync()
    {
        var forwarder = new OutboxForwarder(Services.GetRequiredService<IServiceScopeFactory>(), Clock, NullLogger<OutboxForwarder>.Instance);

        await using var scope = Services.CreateAsyncScope();
        var services = scope.ServiceProvider;
        await forwarder.ForwardDueAsync(services.GetRequiredService<AgentDbContext>(), services.GetRequiredService<IIngestClient>(), CancellationToken.None);
    }

    public async Task<List<OutboxMessage>> OutboxAsync()
    {
        await using var scope = Services.CreateAsyncScope();
        return await scope.ServiceProvider.GetRequiredService<AgentDbContext>().Outbox.AsNoTracking().OrderBy(message => message.ReceivedAt).ToListAsync();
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
/// Stands in for the Backend's ingest endpoint. It remembers every report the Agent delivered,
/// and the test decides how it behaves: up, down, or answering with a given status.
/// Like the real Backend, it answers a repeated message with the event it already has.
///
/// עברית: עומד במקום נקודת הקליטה (ingest) של ה-Backend. הוא זוכר כל דיווח שה-Agent מסר,
/// והבדיקה מחליטה איך הוא מתנהג: למעלה, למטה, או עונה בסטטוס נתון.
/// כמו ה-Backend האמיתי, הוא עונה להודעה חוזרת עם האירוע שכבר יש לו.
/// </summary>
public sealed class FakeBackend : HttpMessageHandler
{
    private readonly ConcurrentQueue<(string? AgentKey, IncomingEventV1 Report)> _delivered = new();
    private readonly ConcurrentDictionary<Guid, string> _events = new();
    private int _attempts;

    /// <summary>
    /// When true, every call fails the way a server that is not running does.
    /// עברית: כש-true, כל קריאה נכשלת כמו מול שרת שאינו רץ.
    /// </summary>
    public bool Down { get; set; }

    /// <summary>
    /// When set, every call is answered with this status and nothing is accepted.
    /// עברית: כשמוגדר, כל קריאה נענית בסטטוס הזה ושום דבר לא מתקבל.
    /// </summary>
    public HttpStatusCode? AnswerWith { get; set; }

    /// <summary>
    /// How many times the Agent called, whatever the answer was.
    /// עברית: כמה פעמים ה-Agent קרא, בלי קשר לתשובה.
    /// </summary>
    public int Attempts => _attempts;

    public IReadOnlyList<IncomingEventV1> Delivered => [.. _delivered.Select(delivered => delivered.Report)];

    public IReadOnlyList<string?> AgentKeys => [.. _delivered.Select(delivered => delivered.AgentKey)];

    public void Reset()
    {
        Down = false;
        AnswerWith = null;
        _attempts = 0;
        _delivered.Clear();
        _events.Clear();
    }

    protected override async Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellation)
    {
        Interlocked.Increment(ref _attempts);
        if (Down)
        {
            throw new HttpRequestException("The Backend is down");
        }

        if (AnswerWith is { } status)
        {
            return new HttpResponseMessage(status);
        }

        Assert.Equal("/internal/ingest/events", request.RequestUri!.AbsolutePath);
        var report = (await request.Content!.ReadFromJsonAsync<IncomingEventV1>(cancellation))!;
        var agentKey = request.Headers.TryGetValues(BackendOptions.AgentKeyHeader, out var values) ? values.Single() : null;
        _delivered.Enqueue((agentKey, report));

        var duplicate = _events.ContainsKey(report.MessageId);
        var eventId = _events.GetOrAdd(report.MessageId, _ => $"EV-{_events.Count + 1}");
        return new HttpResponseMessage(HttpStatusCode.OK) { Content = JsonContent.Create(new IncomingEventResult { EventId = eventId, Duplicate = duplicate }) };
    }
}
