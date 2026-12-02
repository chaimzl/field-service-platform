using FieldService.Backend.Application;
using FieldService.Backend.Persistence;
using FieldService.Backend.Tests.Support;
using Microsoft.Extensions.DependencyInjection;

namespace FieldService.Backend.Tests;

/// <summary>
/// A hub message carries only an id, and the client reads the event the moment it arrives.
/// So the message must not leave while the change is still inside an open transaction.
/// The whole flow, with a real browser, is in apps/system-e2e; here the rule itself is checked.
/// עברית: הודעת hub נושאת רק מזהה, והלקוח קורא את האירוע ברגע שהיא מגיעה.
/// לכן אסור שההודעה תצא כשהשינוי עדיין בתוך טרנזקציה פתוחה.
/// הזרימה המלאה, עם דפדפן אמיתי, נמצאת ב-apps/system-e2e; כאן נבדק הכלל עצמו.
/// </summary>
[Collection(BackendCollection.Name)]
public sealed class AfterCommitTests(BackendFactory backend)
{
    [Fact]
    public async Task Without_a_transaction_the_announcement_leaves_at_once()
    {
        await using var scope = backend.Services.CreateAsyncScope();
        var afterCommit = scope.ServiceProvider.GetRequiredService<AfterCommit>();
        var announced = false;

        await afterCommit.AnnounceAsync(() => Task.FromResult(announced = true));

        Assert.True(announced);
    }

    [Fact]
    public async Task Inside_a_transaction_the_announcement_waits_for_the_commit()
    {
        await using var scope = backend.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<BackendDbContext>();
        var afterCommit = scope.ServiceProvider.GetRequiredService<AfterCommit>();
        var announced = false;

        await using (var transaction = await db.Database.BeginTransactionAsync())
        {
            await afterCommit.AnnounceAsync(() => Task.FromResult(announced = true));
            Assert.False(announced);

            await transaction.CommitAsync();
        }

        await afterCommit.CommittedAsync();
        Assert.True(announced);
    }
}
