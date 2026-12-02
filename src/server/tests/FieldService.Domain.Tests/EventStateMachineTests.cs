using FieldService.Domain;

namespace FieldService.Domain.Tests;

public class EventStateMachineTests
{
    /// <summary>
    /// The whole table, as the assignment's design defines it. A move that is not listed must not exist.
    /// עברית: הטבלה כולה, כפי שהעיצוב של המטלה מגדיר אותה. מעבר שלא מופיע כאן לא אמור להתקיים.
    /// </summary>
    private static readonly Dictionary<(EventStatus From, EventStatus To), TransitionActor> Expected = new()
    {
        [(EventStatus.New, EventStatus.Cancelled)] = TransitionActor.Dispatcher,
        [(EventStatus.Assigned, EventStatus.InProgress)] = TransitionActor.Assignee,
        [(EventStatus.Assigned, EventStatus.Cancelled)] = TransitionActor.Dispatcher,
        [(EventStatus.InProgress, EventStatus.WaitingForInfo)] = TransitionActor.Assignee,
        [(EventStatus.InProgress, EventStatus.Done)] = TransitionActor.DispatcherOrAssignee,
        [(EventStatus.InProgress, EventStatus.Cancelled)] = TransitionActor.Dispatcher,
        [(EventStatus.WaitingForInfo, EventStatus.InProgress)] = TransitionActor.Assignee,
        [(EventStatus.WaitingForInfo, EventStatus.Cancelled)] = TransitionActor.Dispatcher,
    };

    [Fact]
    public void Every_pair_of_statuses_matches_the_table()
    {
        foreach (var from in Enum.GetValues<EventStatus>())
        {
            foreach (var to in Enum.GetValues<EventStatus>())
            {
                TransitionActor? expected = Expected.TryGetValue((from, to), out var actor) ? actor : null;
                Assert.Equal(expected, EventStateMachine.WhoMayMove(from, to));
            }
        }
    }

    [Theory]
    [InlineData(EventStatus.Done)]
    [InlineData(EventStatus.Cancelled)]
    public void A_final_status_leads_nowhere(EventStatus final)
    {
        Assert.False(EventStateMachine.IsActive(final));
        Assert.All(Enum.GetValues<EventStatus>(), to => Assert.Null(EventStateMachine.WhoMayMove(final, to)));
    }
}
