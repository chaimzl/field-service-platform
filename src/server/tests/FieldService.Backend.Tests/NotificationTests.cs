using System.Net;
using FieldService.Backend.Api;
using FieldService.Backend.Persistence;
using FieldService.Backend.Tests.Support;
using FieldService.Domain;

namespace FieldService.Backend.Tests;

/// <summary>
/// The two notification modes: over the hub while the user is connected, and Web Push when the
/// client did not confirm that the notification reached it.
/// עברית: שני מצבי ההתראה: דרך ה-hub כשהמשתמש מחובר, ו-Push כשהלקוח לא אישר שההתראה הגיעה אליו.
/// </summary>
[Collection(BackendCollection.Name)]
public sealed class NotificationTests(BackendFactory backend)
{
    private static readonly TimeSpan LongerThanThePushDelay = TimeSpan.FromMinutes(1);

    [Fact]
    public async Task A_connected_user_who_confirms_a_notification_gets_no_push()
    {
        var dispatcher = await backend.SignInAsync(UserRole.Dispatcher);
        var browser = await dispatcher.RegisterForPushAsync();
        await using var hub = await backend.ConnectToHubAsync(dispatcher);

        var eventId = await backend.ReportEventAsync();

        // The hub says only which event and which notification; the client reads them through the API.
        // עברית: ה-hub אומר רק איזה אירוע ואיזו התראה; הלקוח קורא אותם דרך ה-API.
        await hub.WaitForAsync("EventCreated", "eventId", eventId);
        var notificationId = await NotificationIdForAsync(dispatcher, eventId);
        await hub.WaitForAsync("NotificationAvailable", "notificationId", notificationId);

        // First the content, then - only after it is on the screen - the confirmation.
        // עברית: קודם התוכן, ורק אחרי שהוא על המסך - האישור.
        var shown = await dispatcher.GetAsync<UserNotificationDto>($"notifications/{notificationId}");
        var confirmation = await dispatcher.PostAsync($"notifications/{notificationId}/received");
        backend.Clock.Advance(LongerThanThePushDelay);
        await backend.DeliverDuePushAsync();

        Assert.Equal(eventId, shown.EventId);
        Assert.Equal(HttpStatusCode.NoContent, confirmation.StatusCode);
        var stored = (await dispatcher.GetAsync<List<UserNotificationDto>>("notifications")).Single(n => n.Id == notificationId);
        Assert.Equal(NotificationChannel.Live, stored.Channel);
        Assert.Empty(backend.Push.PayloadsFor(browser));
    }

    [Fact]
    public async Task Reading_a_notification_without_confirming_it_does_not_stop_the_push()
    {
        var dispatcher = await backend.SignInAsync(UserRole.Dispatcher);
        var browser = await dispatcher.RegisterForPushAsync();
        await using var hub = await backend.ConnectToHubAsync(dispatcher);
        var eventId = await backend.ReportEventAsync();
        await hub.WaitForAsync("EventCreated", "eventId", eventId);
        var notificationId = await NotificationIdForAsync(dispatcher, eventId);

        // The client read the content but failed before it could show it.
        // עברית: הלקוח קרא את התוכן אבל נכשל לפני שהספיק להציג אותו.
        await dispatcher.GetAsync<UserNotificationDto>($"notifications/{notificationId}");
        backend.Clock.Advance(LongerThanThePushDelay);
        await backend.DeliverDuePushAsync();

        Assert.Single(backend.Push.PayloadsFor(browser));
    }

    [Fact]
    public async Task A_notification_of_another_user_is_not_found()
    {
        var dispatcher = await backend.SignInAsync(UserRole.Dispatcher);
        var technician = await backend.SignInAsync(UserRole.Technician);
        var eventId = await backend.ReportEventAsync();
        var notificationId = await NotificationIdForAsync(dispatcher, eventId);

        var read = await technician.GetAsync($"notifications/{notificationId}");
        var confirm = await technician.PostAsync($"notifications/{notificationId}/received");

        Assert.Equal(HttpStatusCode.NotFound, read.StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, confirm.StatusCode);
    }

    [Fact]
    public async Task A_connected_user_who_does_not_confirm_gets_push_after_the_delay()
    {
        var dispatcher = await backend.SignInAsync(UserRole.Dispatcher);
        var browser = await dispatcher.RegisterForPushAsync();
        await using var hub = await backend.ConnectToHubAsync(dispatcher);

        var eventId = await backend.ReportEventAsync();
        await hub.WaitForAsync("EventCreated", "eventId", eventId);

        await backend.DeliverDuePushAsync();
        Assert.Empty(backend.Push.PayloadsFor(browser));

        // The connection looked open, but nothing came back from the client.
        // עברית: החיבור נראה פתוח, אבל שום דבר לא חזר מהלקוח.
        backend.Clock.Advance(LongerThanThePushDelay);
        await backend.DeliverDuePushAsync();

        var payload = Assert.Single(backend.Push.PayloadsFor(browser));
        Assert.Contains($"notifications/open?kind=eventCreated\\u0026eventId={eventId}", payload);
        var notification = (await dispatcher.GetAsync<List<UserNotificationDto>>("notifications")).Single(n => n.EventId == eventId);
        Assert.Equal(NotificationChannel.Push, notification.Channel);
    }

    [Fact]
    public async Task A_user_who_is_not_connected_gets_push_at_once()
    {
        var dispatcher = await backend.SignInAsync(UserRole.Dispatcher);
        var technician = await backend.SignInAsync(UserRole.Technician);
        var phone = await technician.RegisterForPushAsync();
        var eventId = await backend.ReportEventAsync();

        await dispatcher.PostAsync<FieldEventDto>($"events/{eventId}/assign", new AssignRequest(technician.User.Id.ToString(), 1));
        await backend.DeliverDuePushAsync();

        var payload = Assert.Single(backend.Push.PayloadsFor(phone));
        Assert.Contains("kind=eventAssigned", payload);
    }

    [Fact]
    public async Task A_user_with_two_devices_gets_the_push_on_both()
    {
        var dispatcher = await backend.SignInAsync(UserRole.Dispatcher);
        var technician = await backend.SignInAsync(UserRole.Technician);
        var phone = await technician.RegisterForPushAsync();
        var computer = await technician.RegisterForPushAsync();
        var eventId = await backend.ReportEventAsync();

        await dispatcher.PostAsync<FieldEventDto>($"events/{eventId}/assign", new AssignRequest(technician.User.Id.ToString(), 1));
        await backend.DeliverDuePushAsync();

        Assert.Contains("kind=eventAssigned", Assert.Single(backend.Push.PayloadsFor(phone)));
        Assert.Contains("kind=eventAssigned", Assert.Single(backend.Push.PayloadsFor(computer)));
    }

    [Fact]
    public async Task A_subscription_that_the_push_service_no_longer_knows_is_deleted()
    {
        var dispatcher = await backend.SignInAsync(UserRole.Dispatcher);
        var technician = await backend.SignInAsync(UserRole.Technician);
        var phone = await technician.RegisterForPushAsync();
        backend.Push.MarkGone(phone);
        var eventId = await backend.ReportEventAsync();

        await dispatcher.PostAsync<FieldEventDto>($"events/{eventId}/assign", new AssignRequest(technician.User.Id.ToString(), 1));
        await backend.DeliverDuePushAsync();

        var technicians = await dispatcher.GetAsync<List<TechnicianDto>>("technicians");
        Assert.False(technicians.Single(t => t.Id == technician.User.Id.ToString()).PushRegistered);
    }

    [Fact]
    public async Task A_notification_can_be_marked_as_read()
    {
        var dispatcher = await backend.SignInAsync(UserRole.Dispatcher);
        var eventId = await backend.ReportEventAsync();
        var notificationId = await NotificationIdForAsync(dispatcher, eventId);

        await dispatcher.PostAsync("notifications/read", new MarkNotificationsReadRequest([notificationId], All: false));

        var notification = (await dispatcher.GetAsync<List<UserNotificationDto>>("notifications")).Single(n => n.Id == notificationId);
        Assert.True(notification.Read);
        Assert.Equal(NotificationKind.EventCreated, notification.Kind);
    }

    private static async Task<string> NotificationIdForAsync(SignedInClient user, string eventId) =>
        (await user.GetAsync<List<UserNotificationDto>>("notifications")).Single(notification => notification.EventId == eventId).Id;
}
