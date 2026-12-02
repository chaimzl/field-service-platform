using System.Net;
using FieldService.Backend.Tests.Support;

namespace FieldService.Backend.Tests;

/// <summary>
/// The Backend also serves the built client apps, each under its prefix (see Api/ClientApps.cs).
/// The tests use a small stand-in for the build output, which the factory creates.
/// עברית: ה-Backend מגיש גם את אפליקציות הלקוח הבנויות, כל אחת תחת הקידומת שלה (ראו Api/ClientApps.cs).
/// הבדיקות משתמשות בתחליף קטן לתוצר ה-build, שה-factory יוצר.
/// </summary>
[Collection(BackendCollection.Name)]
public sealed class ClientAppsTests(BackendFactory backend)
{
    [Theory]
    [InlineData("/dispatcher/", "dispatcher-web")]
    [InlineData("/technician/", "technician-pwa")]
    public async Task Each_prefix_serves_the_page_of_its_own_app(string address, string app)
    {
        var response = await SignedInClient.PlainClient(backend).GetAsync(address);

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        Assert.Equal("text/html", response.Content.Headers.ContentType?.MediaType);
        Assert.Contains(app, await response.Content.ReadAsStringAsync());
        Assert.True(response.Headers.CacheControl?.NoCache);
    }

    [Fact]
    public async Task The_address_of_a_screen_gets_the_page_of_the_app()
    {
        var response = await SignedInClient.PlainClient(backend).GetAsync("/dispatcher/events/EV-1851");

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        Assert.Contains("dispatcher-web", await response.Content.ReadAsStringAsync());
    }

    [Fact]
    public async Task A_file_of_the_app_is_served_and_a_missing_file_is_not_found()
    {
        var client = SignedInClient.PlainClient(backend);

        var file = await client.GetAsync("/technician/main.js");
        var missing = await client.GetAsync("/technician/missing.js");

        Assert.Equal(HttpStatusCode.OK, file.StatusCode);
        Assert.Equal("text/javascript", file.Content.Headers.ContentType?.MediaType);
        Assert.Equal(HttpStatusCode.NotFound, missing.StatusCode);
    }

    [Theory]
    [InlineData("/dispatcher/api/no-such-thing")]
    [InlineData("/no-prefix")]
    public async Task An_address_that_is_not_part_of_an_app_is_not_found(string address)
    {
        var response = await SignedInClient.PlainClient(backend).GetAsync(address);

        // An unknown API address must not be answered with the page of the app.
        // עברית: כתובת API לא מוכרת לא צריכה לקבל כתשובה את הדף של האפליקציה.
        Assert.Equal(HttpStatusCode.NotFound, response.StatusCode);
    }
}
