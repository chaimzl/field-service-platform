using System.Net;
using FieldService.Backend.Api;
using FieldService.Backend.Tests.Support;
using FieldService.Domain;

namespace FieldService.Backend.Tests;

[Collection(BackendCollection.Name)]
public sealed class SessionTests(BackendFactory backend)
{
    [Fact]
    public async Task A_call_without_a_session_is_refused()
    {
        var response = await SignedInClient.PlainClient(backend).GetAsync("/dispatcher/api/events");

        Assert.Equal(HttpStatusCode.Unauthorized, response.StatusCode);
        Assert.Equal("invalid_credentials", await response.ProblemCodeAsync());
    }

    [Fact]
    public async Task A_wrong_password_is_refused()
    {
        var user = await backend.AddUserAsync(UserRole.Dispatcher);

        var response = await SignedInClient.PostLoginAsync(backend, Session.DispatcherPrefix, user.UserName, "not-the-password");

        Assert.Equal(HttpStatusCode.Unauthorized, response.StatusCode);
        Assert.Equal("invalid_credentials", await response.ProblemCodeAsync());
    }

    [Fact]
    public async Task A_client_signs_in_only_users_of_its_own_role()
    {
        var technician = await backend.AddUserAsync(UserRole.Technician);

        var response = await SignedInClient.PostLoginAsync(backend, Session.DispatcherPrefix, technician.UserName, BackendFactory.Password);

        Assert.Equal(HttpStatusCode.Forbidden, response.StatusCode);
        Assert.Equal("forbidden", await response.ProblemCodeAsync());
    }

    [Fact]
    public async Task The_session_cookies_are_limited_to_the_prefix_of_the_client()
    {
        var user = await backend.AddUserAsync(UserRole.Technician);

        var response = await SignedInClient.PostLoginAsync(backend, Session.TechnicianPrefix, user.UserName, BackendFactory.Password);

        var cookies = response.Headers.GetValues("Set-Cookie").ToList();
        var session = Assert.Single(cookies, cookie => cookie.StartsWith($"{Session.CookieName}="));
        var csrf = Assert.Single(cookies, cookie => cookie.StartsWith($"{Csrf.CookieName}="));
        Assert.Contains("path=/technician", session);
        Assert.Contains("httponly", session);
        Assert.Contains("samesite=strict", session);
        Assert.Contains("path=/technician", csrf);
        Assert.DoesNotContain("httponly", csrf);

        // The browser sends both cookies over HTTPS only.
        // עברית: הדפדפן שולח את שני ה-cookies רק ב-HTTPS.
        Assert.Contains("secure", session);
        Assert.Contains("secure", csrf);
    }

    [Fact]
    public async Task The_signed_in_user_is_returned_by_me()
    {
        var dispatcher = await backend.SignInAsync(UserRole.Dispatcher);

        var me = await dispatcher.GetAsync<UserDto>("auth/me");

        Assert.Equal(dispatcher.User.Id.ToString(), me.Id);
        Assert.Equal(UserRole.Dispatcher, me.Role);
    }

    [Fact]
    public async Task A_change_without_the_csrf_header_is_refused()
    {
        var dispatcher = await backend.SignInAsync(UserRole.Dispatcher);
        var eventId = await backend.ReportEventAsync();
        var body = new SetPriorityRequest(true);

        var withoutHeader = await dispatcher.SendAsync(HttpMethod.Put, $"events/{eventId}/priority", body, withCsrfHeader: false);
        var withHeader = await dispatcher.SendAsync(HttpMethod.Put, $"events/{eventId}/priority", body);

        Assert.Equal(HttpStatusCode.Forbidden, withoutHeader.StatusCode);
        Assert.Equal(HttpStatusCode.OK, withHeader.StatusCode);
    }

    [Fact]
    public async Task Signing_out_removes_both_cookies()
    {
        var dispatcher = await backend.SignInAsync(UserRole.Dispatcher);

        var response = await dispatcher.PostAsync("auth/logout");

        Assert.Equal(HttpStatusCode.NoContent, response.StatusCode);
        var cookies = response.Headers.GetValues("Set-Cookie").ToList();
        Assert.Contains(cookies, cookie => cookie.StartsWith($"{Session.CookieName}=;"));
        Assert.Contains(cookies, cookie => cookie.StartsWith($"{Csrf.CookieName}=;"));
    }

    [Fact]
    public async Task A_technician_may_not_use_a_dispatcher_command()
    {
        var technician = await backend.SignInAsync(UserRole.Technician);

        var response = await technician.GetAsync("technicians");

        Assert.Equal(HttpStatusCode.Forbidden, response.StatusCode);
        Assert.Equal("forbidden", await response.ProblemCodeAsync());
    }
}
