using System.Buffers.Text;
using System.Net;
using System.Security.Cryptography;
using System.Text.Json;
using Lib.Net.Http.WebPush;
using Lib.Net.Http.WebPush.Authentication;
using Microsoft.Extensions.Options;
using StoredSubscription = FieldService.Backend.Persistence.PushSubscription;

namespace FieldService.Backend.Notifications;

public sealed class PushOptions
{
    /// <summary>
    /// The VAPID key pair that identifies this server to the browsers' push services.
    /// Left empty in development: a pair is created once and kept in `KeyFile`.
    /// עברית: זוג מפתחות ה-VAPID שמזהה את השרת הזה מול שירותי ה-Push של הדפדפנים.
    /// נשאר ריק בפיתוח: זוג נוצר פעם אחת ונשמר ב-KeyFile.
    /// </summary>
    public string? PublicKey { get; set; }

    public string? PrivateKey { get; set; }
    public string Subject { get; set; } = "mailto:admin@example.test";
    public string KeyFile { get; set; } = "../../.data/vapid-keys.json";
}

public enum PushResult
{
    Sent,

    /// <summary>
    /// The push service says the subscription no longer exists; it should be deleted.
    /// עברית: שירות ה-Push אומר שהמנוי כבר לא קיים; יש למחוק אותו.
    /// </summary>
    Gone,

    Failed,
}

/// <summary>
/// Sends one Web Push message. An interface, so the tests can see what would have been sent.
/// עברית: שולח התראת Push אחת. ממשק, כדי שהבדיקות יוכלו לראות מה היה נשלח.
/// </summary>
public interface IWebPushSender
{
    Task<PushResult> SendAsync(StoredSubscription subscription, string payload, CancellationToken cancellation);
}

public sealed class WebPushSender : IWebPushSender
{
    private readonly PushServiceClient _client;
    private readonly ILogger<WebPushSender> _logger;

    public WebPushSender(HttpClient http, VapidKeys keys, IOptions<PushOptions> options, ILogger<WebPushSender> logger)
    {
        _logger = logger;
        _client = new PushServiceClient(http)
        {
            DefaultAuthentication = new VapidAuthentication(keys.PublicKey, keys.PrivateKey) { Subject = options.Value.Subject },
        };
    }

    public async Task<PushResult> SendAsync(StoredSubscription subscription, string payload, CancellationToken cancellation)
    {
        var target = new Lib.Net.Http.WebPush.PushSubscription { Endpoint = subscription.Endpoint };
        target.SetKey(PushEncryptionKeyName.P256DH, subscription.P256dh);
        target.SetKey(PushEncryptionKeyName.Auth, subscription.Auth);

        try
        {
            await _client.RequestPushMessageDeliveryAsync(target, new PushMessage(payload) { Urgency = PushMessageUrgency.High }, cancellation);
            return PushResult.Sent;
        }
        catch (PushServiceClientException exception) when (exception.StatusCode is HttpStatusCode.NotFound or HttpStatusCode.Gone)
        {
            return PushResult.Gone;
        }
        catch (Exception exception) when (exception is PushServiceClientException or HttpRequestException)
        {
            _logger.LogWarning(exception, "Web Push to user {UserId} failed", subscription.UserId);
            return PushResult.Failed;
        }
        catch (TaskCanceledException exception) when (!cancellation.IsCancellationRequested)
        {
            // HttpClient reports its own timeout as a cancellation. Nobody asked to stop, so the push
            // service did not answer in time: a failed push, tried again like any other.
            // עברית: HttpClient מדווח על ה-timeout שלו כביטול. אף אחד לא ביקש לעצור, ולכן שירות ה-Push
            // לא ענה בזמן: Push שנכשל, ומנסים אותו שוב כמו כל Push שנכשל.
            _logger.LogWarning(exception, "Web Push to user {UserId} got no answer in time", subscription.UserId);
            return PushResult.Failed;
        }
    }
}

public sealed record VapidKeys(string PublicKey, string PrivateKey)
{
    public static VapidKeys Load(PushOptions options, string contentRoot)
    {
        if (!string.IsNullOrWhiteSpace(options.PublicKey) && !string.IsNullOrWhiteSpace(options.PrivateKey))
        {
            return new VapidKeys(options.PublicKey, options.PrivateKey);
        }

        // Browsers tie a subscription to the public key, so the pair must survive a restart.
        // עברית: דפדפנים קושרים מנוי למפתח הציבורי, ולכן הזוג חייב לשרוד הפעלה מחדש.
        var file = Path.GetFullPath(options.KeyFile, contentRoot);
        if (File.Exists(file))
        {
            return JsonSerializer.Deserialize<VapidKeys>(File.ReadAllText(file))!;
        }

        var created = Create();
        Directory.CreateDirectory(Path.GetDirectoryName(file)!);
        File.WriteAllText(file, JsonSerializer.Serialize(created));
        return created;
    }

    /// <summary>
    /// A VAPID pair is a P-256 key: the public part as an uncompressed point (0x04, X, Y), both in base64url.
    /// עברית: זוג VAPID הוא מפתח P-256: החלק הציבורי כנקודה לא דחוסה (0x04, X, Y), שניהם ב-base64url.
    /// </summary>
    private static VapidKeys Create()
    {
        using var key = ECDsa.Create(ECCurve.NamedCurves.nistP256);
        var parameters = key.ExportParameters(includePrivateParameters: true);
        byte[] publicPoint = [0x04, .. parameters.Q.X!, .. parameters.Q.Y!];
        return new VapidKeys(Base64Url.EncodeToString(publicPoint), Base64Url.EncodeToString(parameters.D!));
    }
}
