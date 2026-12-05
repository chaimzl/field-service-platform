using FieldService.Agent.Backend;

namespace FieldService.Agent.Tests;

/// <summary>
/// The Agent's key and the reports travel to the Backend, so the address must be HTTPS.
/// Plain HTTP is accepted only when it was allowed on purpose, for a private network between containers.
/// עברית: המפתח של ה-Agent והדיווחים עוברים ל-Backend, ולכן הכתובת חייבת להיות HTTPS.
/// HTTP רגיל מתקבל רק כשהותר בכוונה, עבור רשת פרטית בין קונטיינרים.
/// </summary>
public sealed class BackendAddressTests
{
    [Fact]
    public void An_https_address_is_accepted()
    {
        var backend = new BackendOptions { Url = "https://backend.test" };

        Assert.Equal(new Uri("https://backend.test"), backend.Address());
    }

    [Fact]
    public void A_plain_http_address_is_refused()
    {
        var backend = new BackendOptions { Url = "http://backend.test" };

        Assert.Throws<InvalidOperationException>(() => backend.Address());
    }

    [Fact]
    public void A_plain_http_address_is_accepted_when_it_was_allowed_on_purpose()
    {
        var backend = new BackendOptions { Url = "http://backend:8080", AllowPlainHttp = true };

        Assert.Equal(new Uri("http://backend:8080"), backend.Address());
    }
}
