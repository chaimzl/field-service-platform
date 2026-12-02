using Microsoft.Data.SqlClient;

namespace FieldService.Backend.Persistence;

/// <summary>
/// Chooses the SQL Server database. With `ConnectionStrings:Backend` set, that server is used.
/// Without it, development runs on SQL Server LocalDB with the database file inside the repository
/// (`src/server/.data/`), so nothing has to be installed or configured.
/// It is the same engine and the same migrations; moving to a real server is one setting.
///
/// עברית: בוחר את מסד ה-SQL Server. כש-ConnectionStrings:Backend מוגדר, משתמשים בשרת הזה.
/// בלעדיו, הפיתוח רץ על SQL Server LocalDB עם קובץ המסד בתוך ה-repository (src/server/.data/),
/// כך שלא צריך להתקין או להגדיר דבר. זה אותו מנוע ואותן migrations; מעבר לשרת אמיתי הוא הגדרה אחת.
/// </summary>
public static class LocalDatabase
{
    public static string ConnectionString(IConfiguration configuration, string contentRoot)
    {
        var configured = configuration.GetConnectionString("Backend");
        if (!string.IsNullOrWhiteSpace(configured))
        {
            return configured;
        }

        var file = Path.GetFullPath(configuration["Database:File"] ?? "../../.data/backend.mdf", contentRoot);
        Directory.CreateDirectory(Path.GetDirectoryName(file)!);

        return new SqlConnectionStringBuilder
        {
            DataSource = @"(localdb)\MSSQLLocalDB",
            AttachDBFilename = file,
            InitialCatalog = configuration["Database:Name"] ?? "FieldService_Backend",
            IntegratedSecurity = true,
        }.ConnectionString;
    }
}
