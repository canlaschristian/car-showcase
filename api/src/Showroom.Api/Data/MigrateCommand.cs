using Microsoft.EntityFrameworkCore;

namespace Showroom.Api.Data;

/// <summary>Brings the database up to date and ends the program: <c>dotnet run -- --migrate</c>.</summary>
public static class MigrateCommand
{
    public const string Switch = "--migrate";

    /// <returns>The exit code of the program: 0 when the database is up to date, otherwise 1.</returns>
    public static async Task<int> RunAsync(WebApplication app)
    {
        try
        {
            await Retry.WhileUnavailableAsync(() => MigrateAsync(app), TimeProvider.System, app.Logger);
            app.Logger.LogInformation("The database is up to date.");
            return 0;
        }
        catch (Exception exception)
        {
            app.Logger.LogError("The database could not be brought up to date. {Reason}", SqlErrors.Describe(exception));
            return 1;
        }
    }

    private static async Task MigrateAsync(WebApplication app)
    {
        await using var scope = app.Services.CreateAsyncScope();
        var database = scope.ServiceProvider.GetRequiredService<ShowroomDb>().Database;

        if (!app.Environment.IsDevelopment())
        {
            // MigrateAsync creates a database that is missing. On Azure that would be one that costs money,
            // so there it has to exist already, and a wrong name is an error.
            await database.OpenConnectionAsync();
        }

        await database.MigrateAsync();
    }
}
