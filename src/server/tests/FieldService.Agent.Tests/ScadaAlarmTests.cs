using System.Net;
using System.Net.Http.Json;
using FieldService.Agent.Ingress;
using FieldService.Agent.Ingress.Adapters;
using FieldService.Agent.Tests.Support;

namespace FieldService.Agent.Tests;

/// <summary>
/// The example source adapter: a SCADA alarm, in SCADA's own format, becomes a report and goes
/// through the same intake as every other report. A key reports only through the door of its format.
/// עברית: ה-source adapter לדוגמה: התראת SCADA, בפורמט של SCADA עצמה, הופכת לדיווח ועוברת באותה
/// קליטה כמו כל דיווח אחר. מפתח מדווח רק דרך הדלת של הפורמט שלו.
/// </summary>
[Collection(AgentCollection.Name)]
public sealed class ScadaAlarmTests(AgentFactory agent) : IAsyncLifetime
{
    public Task InitializeAsync() => agent.ResetAsync();

    public Task DisposeAsync() => Task.CompletedTask;

    private static ScadaAlarm NewAlarm(string? alarmId = null, string? address = "Station 3, 1 Test Street") =>
        new(
            AlarmId: alarmId ?? $"PS3-{Guid.NewGuid():N}",
            Tag: "PS3.P2.FAULT",
            Message: "Pump 2 fault",
            Priority: 1,
            RaisedAt: DateTimeOffset.Parse("2026-12-05T08:14:00+02:00"),
            Station: new ScadaStation("PS3", "Pumping station 3", address, 32.17681, 34.91713),
            Readings:
            [
                new ScadaReading("PS3.P2.CURRENT", "Motor current", 0, "A", Low: 5, High: 40),
                new ScadaReading("PS3.P1.CURRENT", "Pump 1 current", 22.5, "A", Low: 5, High: 40),
            ]);

    [Fact]
    public async Task An_alarm_becomes_a_report_and_is_delivered()
    {
        var alarm = NewAlarm();

        var response = await agent.ReportScadaAlarmAsync(alarm);
        Assert.Equal(HttpStatusCode.Accepted, response.StatusCode);
        var receipt = (await response.Content.ReadFromJsonAsync<Receipt>())!;

        await agent.ForwardDueAsync();

        var delivered = Assert.Single(agent.Backend.Delivered);
        Assert.Equal(receipt.ReceiptId, delivered.MessageId);
        Assert.Equal(AgentFactory.ScadaSourceId, delivered.SourceId);
        Assert.Equal(alarm.AlarmId, delivered.ExternalEventId);
        Assert.Equal("Pump 2 fault · Pumping station 3", delivered.Title);
        Assert.Equal(alarm.RaisedAt, delivered.OccurredAt);
        Assert.Equal("Station 3, 1 Test Street", delivered.Location.Address);

        // A reading outside its limits is marked abnormal; one inside them is not.
        // עברית: קריאה מחוץ לגבולות שלה מסומנת חריגה; קריאה בתוכם לא.
        var current = Assert.Single(delivered.Fields, field => field.Label == "Motor current");
        Assert.Equal("0 A", current.Value);
        Assert.True(current.Abnormal);
        Assert.False(Assert.Single(delivered.Fields, field => field.Label == "Pump 1 current").Abnormal);
    }

    [Fact]
    public async Task The_same_alarm_again_gets_the_same_receipt()
    {
        var alarm = NewAlarm();

        var first = await (await agent.ReportScadaAlarmAsync(alarm)).Content.ReadFromJsonAsync<Receipt>();
        var again = await agent.ReportScadaAlarmAsync(alarm);

        Assert.Equal(HttpStatusCode.Accepted, again.StatusCode);
        Assert.Equal(first!.ReceiptId, (await again.Content.ReadFromJsonAsync<Receipt>())!.ReceiptId);
        Assert.Single(await agent.OutboxAsync());
    }

    [Fact]
    public async Task An_alarm_without_a_station_address_is_refused_in_SCADA_terms()
    {
        var response = await agent.ReportScadaAlarmAsync(NewAlarm(address: null));

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        Assert.Contains("station.address", await response.Content.ReadAsStringAsync());
        Assert.Empty(await agent.OutboxAsync());
    }

    [Fact]
    public async Task A_key_reports_only_through_the_door_of_its_format()
    {
        var standardKeyOnScadaDoor = await agent.ReportScadaAlarmAsync(NewAlarm(), sourceKey: AgentFactory.SourceKey);
        var scadaKeyOnStandardDoor = await agent.ReportAsync(AgentFactory.NewReport(), sourceKey: AgentFactory.ScadaKey);
        var unknownKey = await agent.ReportScadaAlarmAsync(NewAlarm(), sourceKey: "someone-else");

        Assert.Equal(HttpStatusCode.Forbidden, standardKeyOnScadaDoor.StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, scadaKeyOnStandardDoor.StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, unknownKey.StatusCode);
        Assert.Empty(await agent.OutboxAsync());
    }
}
