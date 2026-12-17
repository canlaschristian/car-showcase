using System.Diagnostics;
using Microsoft.Data.SqlClient;
using Microsoft.EntityFrameworkCore;
using Showroom.Api.Data;

namespace Showroom.IntegrationTests;

/// <summary>Starts the program the way a deploy does: with the switch, and looking only at the exit code.</summary>
public sealed class MigrateTests(SqlServer server) : IAsyncDisposable
{
    private readonly string connectionString = server.ConnectionStringFor(TestDatabase.NewName());

    [Fact]
    public async Task It_builds_the_database_and_a_second_run_changes_nothing()
    {
        var cancel = TestContext.Current.CancellationToken;

        Migrate("Development", connectionString).ShouldBe(0);

        await using var db = TestDatabase.Open(connectionString);
        db.Bays.Add(new Bay { AnchorName = "Bay_01", Sequence = 1 });
        await db.SaveChangesAsync(cancel);
        var applied = await db.Database.GetAppliedMigrationsAsync(cancel);

        Migrate("Development", connectionString).ShouldBe(0);

        (await db.Database.GetAppliedMigrationsAsync(cancel)).ShouldBe(applied);
        (await db.Bays.CountAsync(cancel)).ShouldBe(1);
    }

    [Fact]
    public void In_production_a_refused_sign_in_ends_it_at_once()
    {
        var wrongLogin = new SqlConnectionStringBuilder(connectionString)
        {
            InitialCatalog = "master",
            IntegratedSecurity = false,
            UserID = "nobody",
            Password = "wrong",
        };
        var watch = Stopwatch.StartNew();

        Migrate("Production", wrongLogin.ConnectionString).ShouldBe(1);

        watch.Elapsed.ShouldBeLessThan(TimeSpan.FromMinutes(1));
    }

    [Fact]
    public async Task In_production_a_missing_database_is_an_error_and_is_not_created()
    {
        Migrate("Production", connectionString).ShouldBe(1);

        await using var db = TestDatabase.Open(connectionString);
        (await db.Database.CanConnectAsync(TestContext.Current.CancellationToken)).ShouldBeFalse();
    }

    public async ValueTask DisposeAsync()
    {
        await using var db = TestDatabase.Open(connectionString);
        await db.Database.EnsureDeletedAsync();
    }

    private static int Migrate(string environment, string connectionString)
    {
        // The switch comes last, because the configuration takes the word after a switch as its value.
        string[] args = [$"--environment={environment}", $"--ConnectionStrings:Showroom={connectionString}", "--migrate"];

        return (int)typeof(Program).Assembly.EntryPoint!.Invoke(null, [args])!;
    }
}
