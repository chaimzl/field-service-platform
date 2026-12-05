using System.Net;
using System.Net.Http.Json;
using FieldService.Backend.Api;
using FieldService.Backend.Tests.Support;
using FieldService.Domain;
using FieldService.Backend.Ingest;

namespace FieldService.Backend.Tests;

[Collection(BackendCollection.Name)]
public sealed class IngestTests(BackendFactory backend)
{
    [Fact]
    public async Task A_report_without_the_agent_key_is_refused()
    {
        var response = await backend.DeliverReportAsync(backend.NewReport(), agentKey: "someone-else");

        Assert.Equal(HttpStatusCode.Unauthorized, response.StatusCode);
    }

    [Fact]
    public async Task A_report_becomes_a_new_event_that_dispatchers_see()
    {
        var dispatcher = await backend.SignInAsync(UserRole.Dispatcher);
        var report = backend.NewReport(new IncomingField("Pressure", "1.2 bar", Abnormal: true, DispatcherOnly: false));

        var result = await (await backend.DeliverReportAsync(report)).Content.ReadFromJsonAsync<IncomingEventResult>();

        Assert.False(result!.Duplicate);
        var created = await dispatcher.GetAsync<FieldEventDetailsDto>($"events/{result.EventId}");
        Assert.Equal(EventStatus.New, created.Status);
        Assert.Equal(report.Title, created.Title);
        Assert.Equal(report.ExternalEventId, created.Source.ExternalId);
        Assert.Equal(report.SourceName, created.Source.Name);
        Assert.Single(created.History);
    }

    [Fact]
    public async Task A_report_delivered_twice_creates_one_event()
    {
        var dispatcher = await backend.SignInAsync(UserRole.Dispatcher);
        var report = backend.NewReport();

        // The Agent did not get the first answer, so it delivers the same report again.
        // עברית: ה-Agent לא קיבל את התשובה הראשונה, ולכן הוא מוסר את אותו דיווח שוב.
        var first = await (await backend.DeliverReportAsync(report)).Content.ReadFromJsonAsync<IncomingEventResult>();
        var second = await (await backend.DeliverReportAsync(report)).Content.ReadFromJsonAsync<IncomingEventResult>();

        Assert.Equal(first!.EventId, second!.EventId);
        Assert.True(second.Duplicate);
        var events = await dispatcher.GetAsync<List<FieldEventDto>>("events");
        Assert.Single(events, e => e.Source.ExternalId == report.ExternalEventId);
    }

    [Fact]
    public async Task A_report_without_a_title_is_refused()
    {
        var response = await backend.DeliverReportAsync(backend.NewReport() with { Title = " " });

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
    }
}
