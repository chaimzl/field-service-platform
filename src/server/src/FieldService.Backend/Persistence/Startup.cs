using FieldService.Domain;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;

namespace FieldService.Backend.Persistence;

public static class Startup
{
    /// <summary>
    /// In development the server brings its own database up to date and fills it with demo data,
    /// so one command is enough to run it. In production both settings are off: migrations are a
    /// deliberate deployment step, not something every starting process races to do.
    ///
    /// עברית: בפיתוח השרת מעדכן בעצמו את המסד שלו וממלא אותו בנתוני הדגמה, כך שמספיקה פקודה אחת כדי להריץ אותו.
    /// בייצור שתי ההגדרות כבויות: migrations הן שלב פריסה מכוון, ולא משהו שכל תהליך שעולה מתחרה לבצע.
    /// </summary>
    public static async Task PrepareDatabaseAsync(WebApplication app)
    {
        var configuration = app.Configuration;
        await using var scope = app.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<BackendDbContext>();

        if (configuration.GetValue<bool>("Database:MigrateOnStartup"))
        {
            await db.Database.MigrateAsync();
        }

        if (configuration.GetValue<bool>("Seed:Enabled"))
        {
            var password = configuration["Seed:Password"] ?? throw new InvalidOperationException("Seed:Password is not set");
            var passwords = scope.ServiceProvider.GetRequiredService<IPasswordHasher<User>>();
            var clock = scope.ServiceProvider.GetRequiredService<TimeProvider>();
            await DemoSeed.RunAsync(db, passwords, password, clock.GetUtcNow());
        }
    }
}
