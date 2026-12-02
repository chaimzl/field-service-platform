using FieldService.Domain;

namespace FieldService.Domain.Tests;

public class FieldEventTests
{
    private static readonly DateTimeOffset Now = new(2026, 12, 2, 9, 0, 0, TimeSpan.Zero);
    private static readonly Actor Dispatcher = new(1, UserRole.Dispatcher);
    private static readonly Actor Technician = new(10, UserRole.Technician);
    private static readonly Actor OtherTechnician = new(11, UserRole.Technician);

    private static FieldEvent NewEvent() =>
        FieldEvent.Receive(
            "Low pressure",
            "Sensor reports a drop",
            new EventLocation("22 Carmel St", 32.17, 34.9),
            new EventSource("pressure-sensors", "Pressure sensors", "north", "ALM-1"),
            [new EventField { Label = "Pressure", Value = "1.4 bar", Abnormal = true }],
            Now);

    private static FieldEvent AssignedEvent()
    {
        var assigned = NewEvent();
        assigned.Assign(Dispatcher, Technician.UserId, assigned.Version, Now);
        return assigned;
    }

    private static FieldEvent EventInProgress()
    {
        var inProgress = AssignedEvent();
        inProgress.ChangeStatus(Technician, EventStatus.InProgress, null, null, Now);
        return inProgress;
    }

    private static ProblemCode CodeOf(Action command) => Assert.Throws<ProblemException>(command).Code;

    [Fact]
    public void A_received_event_is_new_with_one_history_entry()
    {
        var received = NewEvent();

        Assert.Equal(EventStatus.New, received.Status);
        Assert.Equal(1, received.Version);
        Assert.Null(received.AssigneeId);
        var created = Assert.Single(received.History);
        Assert.Null(created.From);
        Assert.Null(created.ActorId);
    }

    [Fact]
    public void Assign_gives_the_event_to_the_technician()
    {
        var assigned = AssignedEvent();

        Assert.Equal(EventStatus.Assigned, assigned.Status);
        Assert.Equal(Technician.UserId, assigned.AssigneeId);
        Assert.Equal(2, assigned.Version);
        Assert.False(assigned.Acknowledged);
        Assert.Equal(Technician.UserId, assigned.History[^1].AssigneeId);
    }

    [Fact]
    public void A_dispatcher_command_based_on_an_old_version_is_rejected()
    {
        var received = NewEvent();
        received.SetPriority(Dispatcher, true);

        var problem = Assert.Throws<ProblemException>(() => received.Assign(Dispatcher, Technician.UserId, expectedVersion: 1, Now));

        Assert.Equal(ProblemCode.VersionConflict, problem.Code);
        Assert.Equal(2, problem.CurrentVersion);
    }

    [Fact]
    public void Only_a_dispatcher_assigns()
    {
        var received = NewEvent();

        Assert.Equal(ProblemCode.Forbidden, CodeOf(() => received.Assign(Technician, Technician.UserId, 1, Now)));
    }

    [Fact]
    public void An_assigned_event_cannot_be_assigned_again()
    {
        var assigned = AssignedEvent();

        Assert.Equal(ProblemCode.AlreadyAssigned, CodeOf(() => assigned.Assign(Dispatcher, OtherTechnician.UserId, assigned.Version, Now)));
    }

    /// <summary>
    /// The offline case: the technician queued "start" and "finish" without reception.
    /// Neither command knows the version the other one produced.
    /// עברית: המקרה של עבודה בלי קליטה: הטכנאי צבר בתור "התחלה" ו"סיום".
    /// אף פקודה לא יודעת איזו גרסה (version) יצרה הפקודה שלפניה.
    /// </summary>
    [Fact]
    public void A_technician_can_send_several_status_changes_without_a_version()
    {
        var assigned = AssignedEvent();

        assigned.ChangeStatus(Technician, EventStatus.InProgress, null, expectedVersion: null, Now);
        assigned.ChangeStatus(Technician, EventStatus.Done, "Replaced the valve", expectedVersion: null, Now);

        Assert.Equal(EventStatus.Done, assigned.Status);
        Assert.Equal(Now, assigned.ClosedAt);
        Assert.Equal("Replaced the valve", assigned.History[^1].Note);
    }

    [Fact]
    public void Only_the_assigned_technician_starts_the_work()
    {
        var assigned = AssignedEvent();

        Assert.Equal(ProblemCode.Forbidden, CodeOf(() => assigned.ChangeStatus(OtherTechnician, EventStatus.InProgress, null, null, Now)));
        Assert.Equal(ProblemCode.Forbidden, CodeOf(() => assigned.ChangeStatus(Dispatcher, EventStatus.InProgress, null, assigned.Version, Now)));
    }

    [Fact]
    public void A_dispatcher_closes_only_an_event_in_progress()
    {
        var assigned = AssignedEvent();
        Assert.Equal(ProblemCode.InvalidTransition, CodeOf(() => assigned.ChangeStatus(Dispatcher, EventStatus.Done, null, assigned.Version, Now)));

        var inProgress = EventInProgress();
        inProgress.ChangeStatus(Dispatcher, EventStatus.Done, null, inProgress.Version, Now);
        Assert.Equal(EventStatus.Done, inProgress.Status);
    }

    [Fact]
    public void A_dispatcher_cancels_any_active_event_and_a_technician_cannot()
    {
        foreach (var active in new[] { NewEvent(), AssignedEvent(), EventInProgress() })
        {
            Assert.Equal(ProblemCode.Forbidden, CodeOf(() => active.ChangeStatus(Technician, EventStatus.Cancelled, null, null, Now)));

            active.ChangeStatus(Dispatcher, EventStatus.Cancelled, "False alarm", active.Version, Now);
            Assert.Equal(EventStatus.Cancelled, active.Status);
            Assert.False(active.IsActive);
        }
    }

    [Fact]
    public void A_closed_event_accepts_no_command()
    {
        var done = EventInProgress();
        done.ChangeStatus(Technician, EventStatus.Done, null, null, Now);

        Assert.Equal(ProblemCode.InvalidTransition, CodeOf(() => done.ChangeStatus(Technician, EventStatus.InProgress, null, null, Now)));
        Assert.Equal(ProblemCode.InvalidTransition, CodeOf(() => done.Transfer(Dispatcher, OtherTechnician.UserId, done.Version, null, Now)));
        Assert.Equal(ProblemCode.EventClosed, CodeOf(() => done.SetPriority(Dispatcher, true)));
        Assert.Equal(ProblemCode.EventClosed, CodeOf(() => done.AddMessage(Technician, "hello", Now)));
    }

    [Fact]
    public void Transfer_returns_the_event_to_assigned_with_the_new_technician()
    {
        var inProgress = EventInProgress();

        var previous = inProgress.Transfer(Dispatcher, OtherTechnician.UserId, inProgress.Version, "Closer to the site", Now);

        Assert.Equal(Technician.UserId, previous);
        Assert.Equal(EventStatus.Assigned, inProgress.Status);
        Assert.Equal(OtherTechnician.UserId, inProgress.AssigneeId);
        Assert.False(inProgress.Acknowledged);
        var change = inProgress.History[^1];
        Assert.Equal(Technician.UserId, change.PreviousAssigneeId);
        Assert.Equal(OtherTechnician.UserId, change.AssigneeId);

        // The technician who lost the event can no longer act on it.
        // עברית: הטכנאי שאיבד את האירוע כבר לא יכול לפעול עליו.
        Assert.Equal(ProblemCode.Forbidden, CodeOf(() => inProgress.ChangeStatus(Technician, EventStatus.InProgress, null, null, Now)));
    }

    [Fact]
    public void Transfer_needs_an_assignee_and_a_different_technician()
    {
        var received = NewEvent();
        Assert.Equal(ProblemCode.InvalidTransition, CodeOf(() => received.Transfer(Dispatcher, Technician.UserId, received.Version, null, Now)));

        var assigned = AssignedEvent();
        Assert.Equal(ProblemCode.ValidationFailed, CodeOf(() => assigned.Transfer(Dispatcher, Technician.UserId, assigned.Version, null, Now)));
    }

    [Fact]
    public void Priority_changes_the_version_only_when_it_really_changes()
    {
        var received = NewEvent();

        Assert.True(received.SetPriority(Dispatcher, true));
        Assert.False(received.SetPriority(Dispatcher, true));

        Assert.Equal(2, received.Version);
        Assert.Equal(ProblemCode.Forbidden, CodeOf(() => received.SetPriority(Technician, false)));
    }

    [Fact]
    public void A_message_does_not_change_the_version()
    {
        var assigned = AssignedEvent();
        var versionBefore = assigned.Version;

        var message = assigned.AddMessage(Technician, "  On my way  ", Now);

        Assert.Equal("On my way", message.Text);
        Assert.Equal(versionBefore, assigned.Version);
        Assert.Equal(ProblemCode.Forbidden, CodeOf(() => assigned.AddMessage(OtherTechnician, "hi", Now)));
        Assert.Equal(ProblemCode.ValidationFailed, CodeOf(() => assigned.AddMessage(Dispatcher, "   ", Now)));
    }

    [Fact]
    public void A_technician_sees_their_own_events_and_unassigned_ones()
    {
        var received = NewEvent();
        var assigned = AssignedEvent();

        Assert.True(received.CanBeSeenBy(OtherTechnician));
        Assert.True(assigned.CanBeSeenBy(Technician));
        Assert.False(assigned.CanBeSeenBy(OtherTechnician));
        Assert.True(assigned.CanBeSeenBy(Dispatcher));
    }

    [Fact]
    public void Only_the_assigned_technician_acknowledges_and_only_once()
    {
        var assigned = AssignedEvent();

        Assert.Equal(ProblemCode.Forbidden, CodeOf(() => assigned.Acknowledge(OtherTechnician)));
        Assert.True(assigned.Acknowledge(Technician));
        Assert.False(assigned.Acknowledge(Technician));
    }
}
