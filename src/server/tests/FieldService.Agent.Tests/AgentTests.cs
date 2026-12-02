using System.Net;
using System.Net.Http.Json;
using FieldService.Agent.Ingress;
using FieldService.Agent.Outbox;
using FieldService.Agent.Tests.Support;

namespace FieldService.Agent.Tests;

/// <summary>
/// What the Agent promises: a report that got "accepted" is stored and will reach the Backend,
/// once, also when the Backend is down or the source repeats itself.
/// עברית: מה שה-Agent מבטיח: דיווח שקיבל "התקבל" נשמר ויגיע ל-Backend,
/// פעם אחת, גם כשה-Backend למטה או כשהמקור חוזר על עצמו.
/// </summary>
[Collection(AgentCollection.Name)]
public sealed class AgentTests(AgentFactory agent) : IAsyncLifetime
{
    private static readonly TimeSpan LongerThanAnyRetryDelay = TimeSpan.FromMinutes(2);

    public Task InitializeAsync() => agent.ResetAsync();

    public Task DisposeAsync() => Task.CompletedTask;

    [Fact]
    public async Task An_accepted_report_is_stored_first_and_delivered_to_the_Backend()
    {
        var report = AgentFactory.NewReport();

        var receipt = await agent.ReportAcceptedAsync(report);

        // "Accepted" means stored, not delivered: nothing reached the Backend yet.
        // עברית: "התקבל" פירושו נשמר, לא נמסר: שום דבר עוד לא הגיע ל-Backend.
        Assert.Equal("pending", receipt.Status);
        Assert.Equal(OutboxStatus.Pending, Assert.Single(await agent.OutboxAsync()).Status);
        Assert.Empty(agent.Backend.Delivered);

        await agent.ForwardDueAsync();

        var delivered = Assert.Single(agent.Backend.Delivered);
        Assert.Equal(receipt.ReceiptId, delivered.MessageId);
        Assert.Equal(report.ExternalEventId, delivered.ExternalEventId);
        Assert.Equal(report.Title, delivered.Title);
        Assert.Equal(AgentFactory.AgentKey, Assert.Single(agent.Backend.AgentKeys));

        // The source does not say who it is; the Agent derives it from the key.
        // עברית: המקור לא אומר מי הוא; ה-Agent גוזר את זה מהמפתח.
        Assert.Equal(AgentFactory.SourceId, delivered.SourceId);
        Assert.Equal(AgentFactory.AgentName, delivered.AgentName);

        var after = await (await agent.AskForReceiptAsync(receipt.ReceiptId)).Content.ReadFromJsonAsync<Receipt>();
        Assert.Equal("delivered", after!.Status);
        Assert.Equal("EV-1", after.EventId);
    }

    [Fact]
    public async Task A_report_without_a_known_key_is_refused_and_not_stored()
    {
        var withoutKey = await agent.ReportAsync(AgentFactory.NewReport(), sourceKey: null);
        var wrongKey = await agent.ReportAsync(AgentFactory.NewReport(), sourceKey: "someone-else");

        Assert.Equal(HttpStatusCode.Unauthorized, withoutKey.StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, wrongKey.StatusCode);
        Assert.Empty(await agent.OutboxAsync());
    }

    [Fact]
    public async Task A_report_that_is_not_valid_is_refused_and_not_stored()
    {
        var response = await agent.ReportAsync(AgentFactory.NewReport(title: " "));

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        Assert.Empty(await agent.OutboxAsync());
    }

    [Fact]
    public async Task The_same_report_again_gets_the_same_receipt_and_is_delivered_once()
    {
        var report = AgentFactory.NewReport();

        var first = await agent.ReportAcceptedAsync(report);
        var second = await agent.ReportAcceptedAsync(report);
        await agent.ForwardDueAsync();

        Assert.Equal(first.ReceiptId, second.ReceiptId);
        Assert.Single(await agent.OutboxAsync());
        Assert.Single(agent.Backend.Delivered);
    }

    [Fact]
    public async Task The_same_id_with_other_content_is_a_conflict()
    {
        var report = AgentFactory.NewReport();
        await agent.ReportAcceptedAsync(report);

        var changed = await agent.ReportAsync(report with { Title = "Something else" });

        Assert.Equal(HttpStatusCode.Conflict, changed.StatusCode);
        Assert.Single(await agent.OutboxAsync());
    }

    [Fact]
    public async Task Two_sources_may_use_the_same_external_id()
    {
        var report = AgentFactory.NewReport(externalEventId: "ALM-1");

        var fromSensors = await agent.ReportAsync(report);
        var fromCallCenter = await agent.ReportAsync(report, AgentFactory.OtherSourceKey);

        Assert.Equal(HttpStatusCode.Accepted, fromSensors.StatusCode);
        Assert.Equal(HttpStatusCode.Accepted, fromCallCenter.StatusCode);
        Assert.Equal(2, (await agent.OutboxAsync()).Count);
    }

    [Fact]
    public async Task While_the_Backend_is_down_reports_wait_and_arrive_when_it_returns()
    {
        agent.Backend.Down = true;
        var receipt = await agent.ReportAcceptedAsync(AgentFactory.NewReport());

        await agent.ForwardDueAsync();

        var waiting = Assert.Single(await agent.OutboxAsync());
        Assert.Equal(OutboxStatus.Pending, waiting.Status);
        Assert.Equal(1, waiting.Attempts);
        Assert.True(waiting.NextAttemptAt > agent.Clock.GetUtcNow());

        // The next attempt has its time: a round that runs before it does not call the Backend.
        // עברית: לניסיון הבא יש זמן משלו: סבב שרץ לפניו לא קורא ל-Backend.
        await agent.ForwardDueAsync();
        Assert.Equal(1, agent.Backend.Attempts);

        agent.Backend.Down = false;
        agent.Clock.Advance(LongerThanAnyRetryDelay);
        await agent.ForwardDueAsync();

        // The same message id as the first attempt, so the Backend can recognise a repeated delivery.
        // עברית: אותו מזהה הודעה כמו בניסיון הראשון, כדי שה-Backend יזהה מסירה חוזרת.
        Assert.Equal(receipt.ReceiptId, Assert.Single(agent.Backend.Delivered).MessageId);
        Assert.Equal(OutboxStatus.Delivered, Assert.Single(await agent.OutboxAsync()).Status);
    }

    [Fact]
    public async Task When_the_Backend_is_down_the_round_stops_at_the_first_report()
    {
        agent.Backend.Down = true;
        await agent.ReportAcceptedAsync(AgentFactory.NewReport());
        await agent.ReportAcceptedAsync(AgentFactory.NewReport());

        await agent.ForwardDueAsync();

        Assert.Equal(1, agent.Backend.Attempts);
        Assert.All(await agent.OutboxAsync(), message => Assert.Equal(OutboxStatus.Pending, message.Status));
    }

    [Fact]
    public async Task A_report_the_Backend_refuses_is_blocked_and_the_next_one_still_goes()
    {
        agent.Backend.AnswerWith = HttpStatusCode.BadRequest;
        await agent.ReportAcceptedAsync(AgentFactory.NewReport());
        await agent.ForwardDueAsync();

        agent.Backend.AnswerWith = null;
        await agent.ReportAcceptedAsync(AgentFactory.NewReport());
        agent.Clock.Advance(LongerThanAnyRetryDelay);
        await agent.ForwardDueAsync();

        // The refused report is kept for a person to look at; it is not sent again.
        // עברית: הדיווח שסורב נשמר כדי שאדם יבדוק אותו; הוא לא נשלח שוב.
        var outbox = await agent.OutboxAsync();
        Assert.Equal([OutboxStatus.Blocked, OutboxStatus.Delivered], outbox.Select(message => message.Status));
        Assert.Single(agent.Backend.Delivered);
    }

    [Fact]
    public async Task When_the_Backend_does_not_accept_the_Agent_key_nothing_is_lost()
    {
        agent.Backend.AnswerWith = HttpStatusCode.Unauthorized;
        await agent.ReportAcceptedAsync(AgentFactory.NewReport());
        await agent.ReportAcceptedAsync(AgentFactory.NewReport());

        await agent.ForwardDueAsync();

        // The problem is the Agent's configuration, not the reports: the round stops, and they all wait.
        // עברית: הבעיה היא בהגדרות של ה-Agent, לא בדיווחים: הסבב נעצר, וכולם מחכים.
        Assert.Equal(1, agent.Backend.Attempts);
        Assert.All(await agent.OutboxAsync(), message => Assert.Equal(OutboxStatus.Pending, message.Status));

        agent.Backend.AnswerWith = null;
        agent.Clock.Advance(LongerThanAnyRetryDelay);
        await agent.ForwardDueAsync();

        Assert.Equal(2, agent.Backend.Delivered.Count);
    }

    [Fact]
    public async Task A_source_reads_only_its_own_receipts()
    {
        var receipt = await agent.ReportAcceptedAsync(AgentFactory.NewReport());

        var own = await agent.AskForReceiptAsync(receipt.ReceiptId);
        var other = await agent.AskForReceiptAsync(receipt.ReceiptId, AgentFactory.OtherSourceKey);

        Assert.Equal(HttpStatusCode.OK, own.StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, other.StatusCode);
    }

    [Fact]
    public async Task The_Agent_is_ready_while_the_Backend_is_down()
    {
        agent.Backend.Down = true;

        var health = await agent.CreateClient().GetAsync("/health");

        Assert.Equal(HttpStatusCode.OK, health.StatusCode);
    }
}
