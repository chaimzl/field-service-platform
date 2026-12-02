using System.Net;
using FieldService.Agent.Simulator;
using FieldService.Agent.Tests.Support;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.Extensions.Configuration;

namespace FieldService.Agent.Tests;

/// <summary>
/// The source simulator exists only when it was turned on, and then it is a page that calls the
/// Agent's own ingress.
/// עברית: סימולטור המקור קיים רק כשהפעילו אותו, ואז הוא עמוד שקורא ל-ingress של ה-Agent עצמו.
/// </summary>
[Collection(AgentCollection.Name)]
public sealed class SimulatorTests(AgentFactory agent)
{
    [Fact]
    public async Task The_simulator_does_not_exist_unless_it_was_turned_on()
    {
        var response = await agent.CreateClient().GetAsync(SimulatorPage.Path);

        Assert.Equal(HttpStatusCode.NotFound, response.StatusCode);
    }

    [Fact]
    public async Task When_turned_on_the_simulator_is_a_page_that_reports_to_the_ingress()
    {
        await using var withSimulator = agent.WithWebHostBuilder(builder => builder.ConfigureAppConfiguration(
            (_, configuration) => configuration.AddInMemoryCollection(new Dictionary<string, string?> { ["Simulator:Enabled"] = "true" })));
        var client = withSimulator.CreateClient(new WebApplicationFactoryClientOptions { AllowAutoRedirect = false });

        var page = await client.GetAsync(SimulatorPage.Path);
        var withoutSlash = await client.GetAsync("/simulator");

        Assert.Equal(HttpStatusCode.OK, page.StatusCode);
        Assert.Equal("text/html", page.Content.Headers.ContentType?.MediaType);
        Assert.Contains("../ingress/v1/events", await page.Content.ReadAsStringAsync());

        // The page's addresses are relative to /simulator/, so the address without the slash is sent there.
        // עברית: הכתובות בעמוד יחסיות ל-‎/simulator/‎, ולכן הכתובת בלי הלוכסן מופנית לשם.
        Assert.Equal(HttpStatusCode.Redirect, withoutSlash.StatusCode);
        Assert.Equal(SimulatorPage.Path, withoutSlash.Headers.Location?.OriginalString);
    }
}
