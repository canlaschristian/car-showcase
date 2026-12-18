using System.Diagnostics;
using Microsoft.Data.SqlClient;
using Microsoft.EntityFrameworkCore;
using Showroom.Api.Data;
using Showroom.Tests;

namespace Showroom.IntegrationTests;

/// <summary>Starts the program the way a deploy does: with the switch, and looking only at the exit code.</summary>
public sealed class MigrateTests(SqlServer server) : IAsyncDisposable
{
    private readonly string connectionString = server.ConnectionStringFor(TestDatabase.NewName());

    [Fact]
    public async Task It_builds_the_database_with_the_catalogue_and_a_second_run_changes_nothing()
    {
        var cancel = TestContext.Current.CancellationToken;

        Migrate("Development", connectionString).ShouldBe(0);

        await using var db = TestDatabase.Open(connectionString);
        var applied = await db.Database.GetAppliedMigrationsAsync(cancel);
        (await SlugsAsync()).ShouldBe(["porsche-911-turbo-1975", "bmw-m3-1986", "mazda-rx7-1992", "audi-r8-2015", "lancia-delta-integrale-1993"]);

        Migrate("Development", connectionString).ShouldBe(0);

        (await db.Database.GetAppliedMigrationsAsync(cancel)).ShouldBe(applied);
        (await SlugsAsync()).Count.ShouldBe(5);

        Task<List<string>> SlugsAsync() => db.Cars.OrderBy(x => x.Bay!.Sequence).Select(x => x.Slug).ToListAsync(cancel);
    }

    [Fact]
    public async Task A_mistake_in_the_seed_files_ends_it_before_the_database_changes()
    {
        var project = Directory.CreateTempSubdirectory("longhall-project-");
        Directory.CreateDirectory(Path.Combine(project.FullName, "Data", "Seed"));
        await File.WriteAllTextAsync(Path.Combine(project.FullName, "Data", "Seed", "bays.json"), "[{ ]", TestContext.Current.CancellationToken);

        Migrate("Development", connectionString, project.FullName).ShouldBe(1);

        await using var db = TestDatabase.Open(connectionString);
        (await db.Database.CanConnectAsync(TestContext.Current.CancellationToken)).ShouldBeFalse();
        project.Delete(recursive: true);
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

    private static int Migrate(string environment, string connectionString, string? project = null)
    {
        // The switch comes last, because the configuration takes the word after a switch as its value.
        string[] args =
        [
            $"--environment={environment}",
            $"--contentRoot={project ?? ApiProject.Folder}",
            $"--ConnectionStrings:Showroom={connectionString}",
            "--migrate",
        ];

        return (int)typeof(Program).Assembly.EntryPoint!.Invoke(null, [args])!;
    }
}
