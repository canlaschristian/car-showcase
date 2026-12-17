using Microsoft.EntityFrameworkCore;
using Showroom.Api.Data.Seed;

namespace Showroom.Api.Data;

/// <summary>Brings tables and catalogue up to date and ends the program: <c>dotnet run -- --migrate</c>.</summary>
public static class MigrateCommand
{
    public const string Switch = "--migrate";

    /// <returns>The exit code of the program: 0 when the database is up to date, otherwise 1.</returns>
    public static async Task<int> RunAsync(WebApplication app)
    {
        try
        {
            // First of all, because a mistake in the files should not leave a database that is half up to date.
            var files = SeedFiles.Read(Path.Combine(app.Environment.ContentRootPath, "Data", "Seed"));

            await Retry.WhileUnavailableAsync(() => MigrateAsync(app, files), TimeProvider.System, app.Logger);
            app.Logger.LogInformation("The database is up to date.");
            return 0;
        }
        catch (Exception exception)
        {
            app.Logger.LogError("The database could not be brought up to date. {Reason}", SqlErrors.Describe(exception));
            return 1;
        }
    }

    private static async Task MigrateAsync(WebApplication app, SeedFiles files)
    {
        await using var scope = app.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<ShowroomDb>();

        if (!app.Environment.IsDevelopment())
        {
            // MigrateAsync creates a database that is missing. On Azure that would be one that costs money,
            // so there it has to exist already, and a wrong name is an error.
            await db.Database.OpenConnectionAsync();
        }

        await db.Database.MigrateAsync();
        await SeedLoader.LoadAsync(db, files);
    }
}
