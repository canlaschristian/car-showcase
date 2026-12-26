using System.Diagnostics;
using Microsoft.Data.SqlClient;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
using Showroom.Api.Data;
using Showroom.Tests;

namespace Showroom.IntegrationTests;

/// <summary>Starts the program the way a deploy does: with the switch, and looking only at the exit code.</summary>
public sealed class MigrateTests(SqlServer server) : IAsyncDisposable
{
    /// <summary>Rows as the first version left them online, with a build of a day when the light around the car cost $120.</summary>
    private const string RowsOfTheFirstVersion = """
        INSERT OptionGroups (Code, Label, Control, SortOrder) VALUES ('accent', 'Accent light', 'swatch', 1), ('caliper', 'Brake calipers', 'swatch', 2);
        INSERT Options (OptionGroupId, Code, Label, SwatchHex) SELECT Id, 'accent-amber', 'Amber', '#FFB066' FROM OptionGroups WHERE Code = 'accent';
        INSERT Cars (Slug, Make, Model, ModelYear, WallText, Blurb, BasePrice, AssetFolder)
        VALUES ('porsche-911-turbo-1975', 'Porsche', '911', 1975, '911 TURBO', 'Turbocharged.', 148000, 'porsche-911-turbo-1975/v2');
        INSERT CameraPresets (CarId, Code, Label, AzimuthDeg, ElevationDeg, DistanceM, TargetHeightM, FovDeg, SortOrder)
        SELECT Id, 'side', 'Side', 0, 4, 7, 1.1, 42, 1 FROM Cars;
        INSERT CarOptions (CarId, OptionId, OptionGroupId, Price, SortOrder) SELECT Cars.Id, Options.Id, OptionGroupId, 120, 1 FROM Cars, Options;

        DECLARE @build uniqueidentifier = NEWID();
        INSERT Builds (Id, ShareCode, CarId, CameraCode, TotalPrice) SELECT @build, '7kq2m9xt', Id, 'side', 148120 FROM Cars;
        INSERT BuildOptions (BuildId, CarId, OptionGroupId, OptionId, PriceAtSave) SELECT @build, CarId, OptionGroupId, OptionId, Price FROM CarOptions;
        """;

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
    public async Task Tables_that_are_full_already_get_their_new_columns()
    {
        // As online, where a later version finds the rows of the version before.
        var cancel = TestContext.Current.CancellationToken;
        await using var db = TestDatabase.Open(connectionString);
        await db.GetService<IMigrator>().MigrateAsync("AddBuilds", cancel);
        await db.Database.ExecuteSqlRawAsync(RowsOfTheFirstVersion, cancel);

        Migrate("Development", connectionString).ShouldBe(0);

        var groups = await db.OptionGroups.AsNoTracking().ToDictionaryAsync(x => x.Code, cancel);
        (groups["accent"].Part, groups["accent"].HiddenHint).ShouldBe((OptionPart.Light, null));
        (groups["caliper"].Part, groups["caliper"].HiddenHint).ShouldBe((OptionPart.Wheels, "behind the rims"));
        groups["caliper"].ShownIn.ShouldBe(["detail"]);
        (await db.CameraPresets.Where(x => x.AlongM != 0).Select(x => x.Code).Distinct().ToListAsync(cancel)).ShouldBe(["detail"]);
        groups["caliper"].ShortLabel.ShouldBe("Calipers");
        (await db.CameraPresets.Where(x => x.ShortLabel != null).Select(x => x.ShortLabel).Distinct().ToListAsync(cancel)).ShouldBe(["¾"]);
    }

    [Fact]
    public async Task A_saved_build_keeps_the_price_of_an_option_that_the_seed_files_give_away_today()
    {
        var cancel = TestContext.Current.CancellationToken;
        await using var db = TestDatabase.Open(connectionString);
        await db.GetService<IMigrator>().MigrateAsync("AddBuilds", cancel);
        await db.Database.ExecuteSqlRawAsync(RowsOfTheFirstVersion, cancel);

        Migrate("Development", connectionString).ShouldBe(0);

        (await db.CarOptions.Where(x => x.Option!.Code == "accent-amber").Select(x => x.Price).Distinct().ToListAsync(cancel)).ShouldBe([0]);
        var build = await db.Builds.AsNoTracking().Include(x => x.Options).SingleAsync(cancel);
        build.TotalPrice.ShouldBe(148_120);
        build.Options.Select(x => x.PriceAtSave).ShouldBe([120]);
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
