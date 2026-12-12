using FieldService.Backend.Persistence;

namespace FieldService.Backend.Application;

/// <summary>
/// Holds the hub messages of a command until its data is really in the database.
/// A hub message carries only an id, and the client answers it by reading the event at once.
/// If the message left while a transaction was still open, that read would return the state from
/// before the command, and nothing would correct the screen afterwards.
/// A command that saves on its own announces at once; a command that runs inside a transaction
/// (see <see cref="IdempotentCommands"/>) announces when the one who opened the transaction commits it.
///
/// עברית: מחזיק את הודעות ה-hub של פקודה עד שהנתונים שלה באמת במסד.
/// הודעת hub נושאת רק מזהה, והלקוח עונה לה בקריאה מיידית של האירוע.
/// אם ההודעה יצאה בזמן שטרנזקציה עדיין פתוחה, הקריאה הזו הייתה מחזירה את המצב שלפני הפקודה,
/// ושום דבר לא היה מתקן את המסך אחר כך.
/// פקודה ששומרת בעצמה מודיעה מיד; פקודה שרצה בתוך טרנזקציה (ראו IdempotentCommands) מודיעה
/// כשמי שפתח את הטרנזקציה סוגר אותה (commit).
/// </summary>
public sealed class AfterCommit(BackendDbContext db)
{
    private readonly List<Func<Task>> _waiting = [];

    public Task AnnounceAsync(Func<Task> announce)
    {
        if (db.Database.CurrentTransaction is null)
        {
            return announce();
        }

        _waiting.Add(announce);
        return Task.CompletedTask;
    }

    /// <summary>
    /// Called by the one who opened the transaction, right after its commit.
    /// עברית: נקרא על ידי מי שפתח את הטרנזקציה, מיד אחרי ה-commit שלה.
    /// </summary>
    public async Task CommittedAsync()
    {
        foreach (var announce in _waiting)
        {
            await announce();
        }

        _waiting.Clear();
    }

    /// <summary>
    /// Called by the one who opened the transaction when it was rolled back: nothing happened, so nothing is announced.
    /// עברית: נקרא על ידי מי שפתח את הטרנזקציה כשהיא בוטלה (rollback): שום דבר לא קרה, ולכן לא מודיעים על כלום.
    /// </summary>
    public void Discard() => _waiting.Clear();
}
