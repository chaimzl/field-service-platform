using System.Buffers.Text;
using System.Security.Cryptography;
using FieldService.Backend.Notifications;
using Microsoft.Extensions.Logging.Abstractions;
using Microsoft.Extensions.Options;
using StoredSubscription = FieldService.Backend.Persistence.PushSubscription;

namespace FieldService.Backend.Tests;

/// <summary>
/// The real Web Push sender against a push service that fails in a given way. No database and no
/// Backend: the sender gets an HttpClient whose handler throws what the network would.
///
/// עברית: שולח ה-Web Push האמיתי מול שירות Push שנכשל בצורה מסוימת. בלי מסד ובלי Backend:
/// השולח מקבל HttpClient שה-handler שלו זורק את מה שהרשת הייתה זורקת.
/// </summary>
public sealed class WebPushSenderTests : IDisposable
{
    private readonly string _folder = Directory.CreateTempSubdirectory("fs-vapid-").FullName;

    [Fact]
    public async Task A_push_service_that_does_not_answer_in_time_is_a_failed_push_and_not_a_crash()
    {
        // HttpClient reports its own timeout as a TaskCanceledException around a TimeoutException.
        // עברית: HttpClient מדווח על ה-timeout שלו כ-TaskCanceledException שעוטף TimeoutException.
        var sender = SenderWhosePushServiceThrows(new TaskCanceledException("timeout", new TimeoutException()));

        var result = await sender.SendAsync(Subscription(), "{}", CancellationToken.None);

        Assert.Equal(PushResult.Failed, result);
    }

    [Fact]
    public async Task A_shutdown_still_stops_the_push()
    {
        var sender = SenderWhosePushServiceThrows(new TaskCanceledException());
        using var stopping = new CancellationTokenSource();
        await stopping.CancelAsync();

        await Assert.ThrowsAnyAsync<OperationCanceledException>(() => sender.SendAsync(Subscription(), "{}", stopping.Token));
    }

    public void Dispose() => Directory.Delete(_folder, recursive: true);

    private WebPushSender SenderWhosePushServiceThrows(Exception failure)
    {
        var options = new PushOptions { KeyFile = Path.Combine(_folder, "vapid-keys.json") };
        var keys = VapidKeys.Load(options, _folder);
        return new WebPushSender(new HttpClient(new ThrowingHandler(failure)), keys, Options.Create(options), NullLogger<WebPushSender>.Instance);
    }

    /// <summary>
    /// A browser's subscription: its P-256 public key and a 16-byte secret, both in base64url.
    /// עברית: מנוי של דפדפן: המפתח הציבורי שלו ב-P-256 וסוד של 16 בתים, שניהם ב-base64url.
    /// </summary>
    private static StoredSubscription Subscription()
    {
        using var key = ECDiffieHellman.Create(ECCurve.NamedCurves.nistP256);
        var point = key.ExportParameters(includePrivateParameters: false).Q;
        byte[] publicKey = [0x04, .. point.X!, .. point.Y!];
        return new StoredSubscription
        {
            UserId = 1,
            Endpoint = "https://push.example.test/subscription",
            P256dh = Base64Url.EncodeToString(publicKey),
            Auth = Base64Url.EncodeToString(RandomNumberGenerator.GetBytes(16)),
        };
    }

    private sealed class ThrowingHandler(Exception failure) : HttpMessageHandler
    {
        protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken) =>
            Task.FromException<HttpResponseMessage>(failure);
    }
}
