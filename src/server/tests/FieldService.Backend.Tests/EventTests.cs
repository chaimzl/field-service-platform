using System.Net;
using FieldService.Backend.Api;
using FieldService.Backend.Persistence;
using FieldService.Backend.Tests.Support;
using FieldService.Domain;
using FieldService.Backend.Ingest;

namespace FieldService.Backend.Tests;

[Collection(BackendCollection.Name)]
public sealed class EventTests(BackendFactory backend)
{
    [Fact]
    public async Task A_technician_sees_only_their_own_events()
    {
        var dispatcher = await backend.SignInAsync(UserRole.Dispatcher);
        var assignee = await backend.SignInAsync(UserRole.Technician);
        var other = await backend.SignInAsync(UserRole.Technician);
        var eventId = await backend.ReportEventAsync();

        await AssignAsync(dispatcher, eventId, assignee);

        Assert.Contains(await assignee.GetAsync<List<FieldEventDto>>("events"), e => e.Id == eventId);
        Assert.DoesNotContain(await other.GetAsync<List<FieldEventDto>>("events"), e => e.Id == eventId);
        Assert.Equal(HttpStatusCode.NotFound, (await other.GetAsync($"events/{eventId}")).StatusCode);
    }

    [Fact]
    public async Task A_technician_sees_a_new_event_without_the_fields_meant_for_dispatchers()
    {
        var dispatcher = await backend.SignInAsync(UserRole.Dispatcher);
        var technician = await backend.SignInAsync(UserRole.Technician);
        var eventId = await backend.ReportEventAsync(
            new IncomingField("Pressure", "1.2 bar", Abnormal: true, DispatcherOnly: false),
            new IncomingField("Reporter phone", "050-0000000", Abnormal: false, DispatcherOnly: true));

        var forDispatcher = await dispatcher.GetAsync<FieldEventDetailsDto>($"events/{eventId}");
        var forTechnician = (await technician.GetAsync<List<FieldEventDto>>("events/unassigned")).Single(e => e.Id == eventId);

        Assert.Equal(["Pressure", "Reporter phone"], forDispatcher.Fields.Select(field => field.Label));
        Assert.Equal(["Pressure"], forTechnician.Fields.Select(field => field.Label));
    }

    [Fact]
    public async Task A_dispatcher_command_with_an_old_version_is_refused()
    {
        var dispatcher = await backend.SignInAsync(UserRole.Dispatcher);
        var technician = await backend.AddUserAsync(UserRole.Technician);
        var eventId = await backend.ReportEventAsync();

        // Another dispatcher changed the event after this one loaded it.
        // עברית: סדרן אחר שינה את האירוע אחרי שהסדרן הזה טען אותו.
        var changed = await (await dispatcher.SendAsync(HttpMethod.Put, $"events/{eventId}/priority", new SetPriorityRequest(true))).ReadAsync<FieldEventDto>();
        var stale = await dispatcher.PostAsync($"events/{eventId}/assign", new AssignRequest(technician.Id.ToString(), changed.Version - 1));

        Assert.Equal(HttpStatusCode.Conflict, stale.StatusCode);
        var problem = await stale.ReadAsync<ProblemBody>();
        Assert.Equal("version_conflict", problem.Code);
        Assert.Equal(changed.Version, problem.CurrentVersion);

        var current = await dispatcher.PostAsync<FieldEventDto>($"events/{eventId}/assign", new AssignRequest(technician.Id.ToString(), changed.Version));
        Assert.Equal(EventStatus.Assigned, current.Status);
        Assert.Equal(technician.Id.ToString(), current.Assignee?.Id);
    }

    [Fact]
    public async Task A_command_repeated_with_the_same_key_runs_once()
    {
        var dispatcher = await backend.SignInAsync(UserRole.Dispatcher);
        var technician = await backend.SignInAsync(UserRole.Technician);
        var eventId = await backend.ReportEventAsync();
        var assigned = await AssignAsync(dispatcher, eventId, technician);
        var key = Guid.NewGuid().ToString();
        var start = new TransitionRequest(EventStatus.InProgress, Note: null, ExpectedVersion: null, assigned.AssignmentNumber);

        // The technician's phone sends the queued command again after a lost answer.
        // עברית: הטלפון של הטכנאי שולח שוב את הפקודה שבתור אחרי תשובה שאבדה.
        var first = await technician.PostAsync<FieldEventDto>($"events/{eventId}/transition", start, key);
        var second = await technician.PostAsync<FieldEventDto>($"events/{eventId}/transition", start, key);

        Assert.Equal(EventStatus.InProgress, first.Status);
        Assert.Equal(first.Version, second.Version);
        var details = await dispatcher.GetAsync<FieldEventDetailsDto>($"events/{eventId}");
        Assert.Single(details.History, change => change.To == EventStatus.InProgress);
    }

    [Fact]
    public async Task The_same_key_sent_twice_at_the_same_moment_runs_once_and_both_get_the_answer()
    {
        var dispatcher = await backend.SignInAsync(UserRole.Dispatcher);
        var technician = await backend.SignInAsync(UserRole.Technician);
        var eventId = await backend.ReportEventAsync();
        var assigned = await AssignAsync(dispatcher, eventId, technician);
        var start = new TransitionRequest(EventStatus.InProgress, Note: null, ExpectedVersion: null, assigned.AssignmentNumber);
        var startKey = Guid.NewGuid().ToString();
        var messageKey = Guid.NewGuid().ToString();

        // Two tabs of the technician app hold the same outbox and send it together.
        // עברית: שתי לשוניות של אפליקציית הטכנאי מחזיקות את אותו תור יוצא ושולחות אותו יחד.
        var starts = await Task.WhenAll(
            technician.PostAsync($"events/{eventId}/transition", start, startKey),
            technician.PostAsync($"events/{eventId}/transition", start, startKey));
        var messages = await Task.WhenAll(
            technician.PostAsync($"events/{eventId}/messages", new SendMessageRequest("בדרך לאתר"), messageKey),
            technician.PostAsync($"events/{eventId}/messages", new SendMessageRequest("בדרך לאתר"), messageKey));

        Assert.All(starts, answer => Assert.True(answer.IsSuccessStatusCode, $"transition answered {(int)answer.StatusCode}"));
        Assert.All(messages, answer => Assert.True(answer.IsSuccessStatusCode, $"message answered {(int)answer.StatusCode}"));
        var first = await starts[0].ReadAsync<FieldEventDto>();
        var second = await starts[1].ReadAsync<FieldEventDto>();
        Assert.Equal(EventStatus.InProgress, first.Status);
        Assert.Equal(first.Version, second.Version);

        var details = await dispatcher.GetAsync<FieldEventDetailsDto>($"events/{eventId}");
        Assert.Single(details.History, change => change.To == EventStatus.InProgress);
        Assert.Single(details.Messages);
    }

    [Fact]
    public async Task A_technician_command_given_before_the_event_was_assigned_again_is_refused()
    {
        var dispatcher = await backend.SignInAsync(UserRole.Dispatcher);
        var technician = await backend.SignInAsync(UserRole.Technician);
        var other = await backend.SignInAsync(UserRole.Technician);
        var eventId = await backend.ReportEventAsync();
        var first = await AssignAsync(dispatcher, eventId, technician);

        // The event goes to another technician and comes back while the command waits on the phone.
        // עברית: האירוע עובר לטכנאי אחר וחוזר בזמן שהפקודה מחכה בטלפון.
        var away = await dispatcher.PostAsync<FieldEventDto>($"events/{eventId}/transfer", new TransferRequest(other.User.Id.ToString(), first.Version, null));
        var back = await dispatcher.PostAsync<FieldEventDto>($"events/{eventId}/transfer", new TransferRequest(technician.User.Id.ToString(), away.Version, null));

        var stale = await technician.PostAsync($"events/{eventId}/transition", new TransitionRequest(EventStatus.InProgress, null, null, first.AssignmentNumber));
        var current = await technician.PostAsync<FieldEventDto>($"events/{eventId}/transition", new TransitionRequest(EventStatus.InProgress, null, null, back.AssignmentNumber));

        Assert.Equal(1, first.AssignmentNumber);
        Assert.Equal(3, back.AssignmentNumber);
        Assert.Equal(HttpStatusCode.Conflict, stale.StatusCode);
        Assert.Equal("assignment_changed", await stale.ProblemCodeAsync());
        Assert.Equal(EventStatus.InProgress, current.Status);
    }

    [Fact]
    public async Task A_technician_cannot_finish_an_event_that_was_not_started()
    {
        var dispatcher = await backend.SignInAsync(UserRole.Dispatcher);
        var technician = await backend.SignInAsync(UserRole.Technician);
        var eventId = await backend.ReportEventAsync();
        var assigned = await AssignAsync(dispatcher, eventId, technician);

        var response = await technician.PostAsync($"events/{eventId}/transition", new TransitionRequest(EventStatus.Done, null, null, assigned.AssignmentNumber));

        Assert.Equal(HttpStatusCode.Conflict, response.StatusCode);
        Assert.Equal("invalid_transition", await response.ProblemCodeAsync());
    }

    [Fact]
    public async Task A_status_change_without_the_field_of_its_role_is_refused()
    {
        var dispatcher = await backend.SignInAsync(UserRole.Dispatcher);
        var technician = await backend.SignInAsync(UserRole.Technician);
        var eventId = await backend.ReportEventAsync();
        var assigned = await AssignAsync(dispatcher, eventId, technician);

        var byDispatcher = await dispatcher.PostAsync($"events/{eventId}/transition", new TransitionRequest(EventStatus.Cancelled, null, ExpectedVersion: null));
        var byTechnician = await technician.PostAsync($"events/{eventId}/transition", new TransitionRequest(EventStatus.InProgress, null, assigned.Version, ExpectedAssignment: null));

        Assert.Equal(HttpStatusCode.BadRequest, byDispatcher.StatusCode);
        Assert.Equal("validation_failed", await byDispatcher.ProblemCodeAsync());
        Assert.Equal(HttpStatusCode.BadRequest, byTechnician.StatusCode);
        Assert.Equal("validation_failed", await byTechnician.ProblemCodeAsync());
        var details = await dispatcher.GetAsync<FieldEventDetailsDto>($"events/{eventId}");
        Assert.Equal(EventStatus.Assigned, details.Status);
    }

    [Fact]
    public async Task After_a_transfer_the_previous_technician_loses_the_event()
    {
        var dispatcher = await backend.SignInAsync(UserRole.Dispatcher);
        var previous = await backend.SignInAsync(UserRole.Technician);
        var next = await backend.SignInAsync(UserRole.Technician);
        var eventId = await backend.ReportEventAsync();
        var assigned = await AssignAsync(dispatcher, eventId, previous);
        await using var previousHub = await backend.ConnectToHubAsync(previous);

        await dispatcher.PostAsync<FieldEventDto>($"events/{eventId}/transfer", new TransferRequest(next.User.Id.ToString(), assigned.Version, "Closer to the site"));

        // The previous technician is told only that the event is no longer theirs.
        // עברית: לטכנאי הקודם מודיעים רק שהאירוע כבר אינו שלו.
        await previousHub.WaitForAsync("EventAccessRevoked", "eventId", eventId);
        Assert.Equal(HttpStatusCode.NotFound, (await previous.GetAsync($"events/{eventId}")).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await next.GetAsync($"events/{eventId}")).StatusCode);
        Assert.Contains(
            await previous.GetAsync<List<UserNotificationDto>>("notifications"),
            notification => notification.Kind == NotificationKind.EventTransferredAway && notification.EventId == eventId);
    }

    [Fact]
    public async Task An_approved_assignment_request_assigns_the_event()
    {
        var dispatcher = await backend.SignInAsync(UserRole.Dispatcher);
        var technician = await backend.SignInAsync(UserRole.Technician);
        var eventId = await backend.ReportEventAsync();

        var created = await technician.PostAsync($"events/{eventId}/assignment-requests", new CreateAssignmentRequest("I am nearby"));
        var repeated = await technician.PostAsync($"events/{eventId}/assignment-requests", new CreateAssignmentRequest(null));
        var request = await created.ReadAsync<AssignmentRequestDto>();
        var decided = await dispatcher.PostAsync<AssignmentRequestDto>($"assignment-requests/{request.Id}/decision", new DecideAssignmentRequest(true));

        Assert.Equal(HttpStatusCode.Created, created.StatusCode);
        Assert.Equal("already_requested", await repeated.ProblemCodeAsync());
        Assert.Equal(AssignmentRequestStatus.Approved, decided.Status);
        var assigned = await technician.GetAsync<FieldEventDetailsDto>($"events/{eventId}");
        Assert.Equal(EventStatus.Assigned, assigned.Status);
        Assert.Equal(technician.User.Id.ToString(), assigned.Assignee?.Id);
    }

    [Fact]
    public async Task A_message_raises_the_unread_counter_of_the_other_side_only()
    {
        var dispatcher = await backend.SignInAsync(UserRole.Dispatcher);
        var technician = await backend.SignInAsync(UserRole.Technician);
        var eventId = await backend.ReportEventAsync();
        await AssignAsync(dispatcher, eventId, technician);

        var sent = await technician.PostAsync($"events/{eventId}/messages", new SendMessageRequest("בדרך לאתר"));

        Assert.Equal(HttpStatusCode.Created, sent.StatusCode);
        Assert.Equal("בדרך לאתר", (await sent.ReadAsync<MessageDto>()).Text);
        Assert.Equal(1, (await dispatcher.GetAsync<FieldEventDetailsDto>($"events/{eventId}")).UnreadMessages);
        Assert.Equal(0, (await technician.GetAsync<FieldEventDetailsDto>($"events/{eventId}")).UnreadMessages);

        await dispatcher.PostAsync($"events/{eventId}/messages/read");
        Assert.Equal(0, (await dispatcher.GetAsync<FieldEventDetailsDto>($"events/{eventId}")).UnreadMessages);
    }

    private static async Task<FieldEventDto> AssignAsync(SignedInClient dispatcher, string eventId, SignedInClient technician)
    {
        var current = await dispatcher.GetAsync<FieldEventDetailsDto>($"events/{eventId}");
        return await dispatcher.PostAsync<FieldEventDto>($"events/{eventId}/assign", new AssignRequest(technician.User.Id.ToString(), current.Version));
    }
}
