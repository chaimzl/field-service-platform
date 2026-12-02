using System.Net.Http.Json;
using System.Text.Json;
using System.Text.Json.Serialization;
using FieldService.Backend.Api;
using FieldService.Backend.Application;
using FieldService.Domain;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.AspNetCore.SignalR.Client;

namespace FieldService.Backend.Tests.Support;

public sealed record ProblemBody(string Title, int Status, string Code, int? CurrentVersion);

public static class Json
{
    public static readonly JsonSerializerOptions Options = new(JsonSerializerDefaults.Web)
    {
        Converters = { new JsonStringEnumConverter(JsonNamingPolicy.CamelCase) },
    };

    public static async Task<T> ReadAsync<T>(this HttpResponseMessage response) =>
        (await response.Content.ReadFromJsonAsync<T>(Options))!;

    public static async Task<string> ProblemCodeAsync(this HttpResponseMessage response) =>
        (await response.ReadAsync<ProblemBody>()).Code;
}

/// <summary>
/// What a browser does for one of the two clients: it keeps the cookies of the sign-in, sends them
/// on every call under the client's prefix, and repeats the `XSRF-TOKEN` cookie in a header.
/// The cookies are handled here by hand so that a test can also leave the header out.
///
/// עברית: מה שדפדפן עושה עבור אחד משני הלקוחות: שומר את ה-cookies של הכניסה, שולח אותם בכל קריאה
/// תחת הקידומת של הלקוח, וחוזר על ה-cookie בשם XSRF-TOKEN בתוך header.
/// ה-cookies מטופלים כאן ידנית כדי שבדיקה תוכל גם להשמיט את ה-header.
/// </summary>
public sealed class SignedInClient
{
    private readonly HttpClient _http;
    private readonly Dictionary<string, string> _cookies;

    private SignedInClient(HttpClient http, TestUser user, Dictionary<string, string> cookies)
    {
        _http = http;
        _cookies = cookies;
        User = user;
    }

    public TestUser User { get; }

    public string Prefix => PrefixOf(User.Role);

    public string CookieHeader => string.Join("; ", _cookies.Select(cookie => $"{cookie.Key}={cookie.Value}"));

    public static string PrefixOf(UserRole role) => role == UserRole.Dispatcher ? Session.DispatcherPrefix : Session.TechnicianPrefix;

    public static HttpClient PlainClient(BackendFactory backend) =>
        backend.CreateClient(new WebApplicationFactoryClientOptions { BaseAddress = BackendFactory.Address, HandleCookies = false, AllowAutoRedirect = false });

    public static Task<HttpResponseMessage> PostLoginAsync(BackendFactory backend, string prefix, string userName, string password) =>
        PlainClient(backend).PostAsJsonAsync($"{prefix}/api/auth/login", new LoginRequest(userName, password));

    public static async Task<SignedInClient> SignInAsync(BackendFactory backend, TestUser user)
    {
        var response = await PostLoginAsync(backend, PrefixOf(user.Role), user.UserName, BackendFactory.Password);
        response.EnsureSuccessStatusCode();

        // "name=value; path=...; httponly" -> name, value
        // עברית: מפרק כל Set-Cookie לשם ולערך.
        var cookies = response.Headers.GetValues("Set-Cookie")
            .Select(header => header.Split(';')[0].Split('=', 2))
            .ToDictionary(parts => parts[0], parts => parts[1]);
        return new SignedInClient(PlainClient(backend), user, cookies);
    }

    public Task<HttpResponseMessage> GetAsync(string path) => SendAsync(HttpMethod.Get, path);

    public Task<HttpResponseMessage> PostAsync(string path, object? body = null, string? idempotencyKey = null) =>
        SendAsync(HttpMethod.Post, path, body, idempotencyKey);

    public async Task<T> GetAsync<T>(string path)
    {
        var response = await GetAsync(path);
        response.EnsureSuccessStatusCode();
        return await response.ReadAsync<T>();
    }

    public async Task<T> PostAsync<T>(string path, object? body = null, string? idempotencyKey = null)
    {
        var response = await PostAsync(path, body, idempotencyKey);
        response.EnsureSuccessStatusCode();
        return await response.ReadAsync<T>();
    }

    public Task<HttpResponseMessage> SendAsync(HttpMethod method, string path, object? body = null, string? idempotencyKey = null, bool withCsrfHeader = true)
    {
        var request = new HttpRequestMessage(method, $"{Prefix}/api/{path}");
        request.Headers.Add("Cookie", CookieHeader);
        if (withCsrfHeader)
        {
            request.Headers.Add(Csrf.HeaderName, _cookies[Csrf.CookieName]);
        }

        if (idempotencyKey is not null)
        {
            request.Headers.Add(IdempotentCommands.HeaderName, idempotencyKey);
        }

        if (body is not null)
        {
            request.Content = JsonContent.Create(body, options: Json.Options);
        }

        return _http.SendAsync(request);
    }

    /// <summary>
    /// Registers a browser for Web Push and returns its endpoint.
    /// עברית: רושם דפדפן להתראות Push ומחזיר את ה-endpoint שלו.
    /// </summary>
    public async Task<string> RegisterForPushAsync()
    {
        var endpoint = $"https://push.example.test/{Guid.NewGuid():N}";
        var response = await SendAsync(HttpMethod.Put, "push/subscriptions", new PushSubscriptionRequest(endpoint, new PushKeys("p256dh", "auth"), "Test browser"));
        response.EnsureSuccessStatusCode();
        return endpoint;
    }
}

/// <summary>
/// Remembers every message the hub sent to one connection.
/// עברית: זוכר כל הודעה שה-hub שלח לחיבור (connection) אחד.
/// </summary>
public sealed class HubListener : IAsyncDisposable
{
    private static readonly string[] MessageNames =
    [
        "EventCreated", "EventChanged", "EventAccessRevoked", "AssignmentRequestChanged", "TechnicianPresenceChanged", "NotificationAvailable",
    ];

    private readonly HubConnection _connection;
    private readonly List<(string Name, JsonElement Payload)> _messages = [];

    public HubListener(HubConnection connection)
    {
        _connection = connection;
        foreach (var name in MessageNames)
        {
            connection.On<JsonElement>(name, payload =>
            {
                lock (_messages)
                {
                    _messages.Add((name, payload));
                }
            });
        }
    }

    /// <summary>
    /// Waits for a message with this name whose field has this value, and returns its payload.
    /// עברית: מחכה להודעה בשם הזה שהשדה שלה שווה לערך הזה, ומחזיר את התוכן שלה.
    /// </summary>
    public async Task<JsonElement> WaitForAsync(string name, string field, string value)
    {
        JsonElement? found = null;
        await Wait.UntilAsync(
            () =>
            {
                lock (_messages)
                {
                    foreach (var message in _messages)
                    {
                        if (message.Name == name && message.Payload.GetProperty(field).GetString() == value)
                        {
                            found = message.Payload;
                        }
                    }
                }

                return found is not null;
            },
            $"hub message {name} with {field}={value}");
        return found!.Value;
    }

    public IReadOnlyList<JsonElement> Received(string name)
    {
        lock (_messages)
        {
            return [.. _messages.Where(message => message.Name == name).Select(message => message.Payload)];
        }
    }

    public ValueTask DisposeAsync() => _connection.DisposeAsync();
}
