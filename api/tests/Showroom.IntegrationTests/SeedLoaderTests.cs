using Microsoft.Data.SqlClient;
using Microsoft.EntityFrameworkCore;
using Showroom.Api.Data;
using Showroom.Api.Data.Seed;

namespace Showroom.IntegrationTests;

/// <summary>The loader makes the tables equal to the files, whatever was in them before.</summary>
public sealed class SeedLoaderTests(SqlServer server) : IAsyncLifetime
{
    private static readonly CarSeed Porsche = new(
        "porsche-911-turbo-1975", "Porsche", "911 Turbo 3.0", 1975, "911 TURBO", "Turbocharged.", 148000, "porsche-911-turbo-1975/v1", true,
        [
            new("engine", "Engine", "https://example.com/911", Text: "3.0 flat six, turbo"),
            new("power", "Power", "https://example.com/911", Number: 260, Unit: "PS", IsHeadline: true),
        ],
        [new("side", "Side", 0, 4, 7, 1.1m, 42), new("top", "Top", 0, 80, 4.6m, 0.4m, 55)],
        [new("paint-signal-red", 0, IsDefault: true), new("paint-lagoon-blue", 650), new("finish-gloss", 0, IsDefault: true), new("finish-matte", 2100)],
        Bay: "Bay_01");

    private static readonly CarSeed Bmw = new(
        "bmw-m3-1986", "BMW", "M3", 1986, "M3", "Built to race.", 92000, "bmw-m3-1986/v1", true,
        [new("power", "Power", "https://example.com/m3", Number: 200, Unit: "PS", IsHeadline: true)],
        [new("side", "Side", 0, 4, 7, 1.1m, 42)],
        [new("paint-signal-red", 0), new("paint-lagoon-blue", 650, IsDefault: true), new("finish-gloss", 0, IsDefault: true)],
        Variant: "E30",
        Bay: "Bay_02");

    private static readonly CarSeed Lancia = new(
        "lancia-delta-integrale-1993", "Lancia", "Delta HF Integrale", 1993, "INTEGRALE", "Rally champion.", 88000, "lancia-delta-integrale-1993/v1", false,
        [],
        [new("side", "Side", 0, 4, 7, 1.1m, 42)],
        [new("paint-signal-red", 0, IsDefault: true), new("finish-gloss", 0, IsDefault: true)],
        Bay: "Bay_03");

    private static readonly SeedFiles Current = new(
        [new("Bay_01", 1), new("Bay_02", 2), new("Bay_03", 3)],
        [
            new("paint", "Paint", OptionControl.Swatch,
            [
                new("paint-signal-red", "Signal red", [Colour(TargetKind.Material, "Body_Paint", "#B5121B"), Colour(TargetKind.Wall, "Light_Wall", "#D8232D")], "#B5121B"),
                new("paint-lagoon-blue", "Lagoon blue", [Colour(TargetKind.Material, "Body_Paint", "#0B4F8A"), Colour(TargetKind.Wall, "Light_Wall", "#1E78D2")], "#0B4F8A"),
            ]),
            new("finish", "Finish", OptionControl.Segmented,
            [
                new("finish-gloss", "Gloss", [Number("roughness", 0.35m), Number("clearcoat", 1)]),
                new("finish-matte", "Matte", [Number("roughness", 0.62m), Number("clearcoat", 0)]),
            ]),
        ],
        [Porsche, Bmw, Lancia],
        [Credit("911", "Porsche AG owns the design.", Porsche.Slug), Credit("M3 E30", "None", Bmw.Slug), Credit("Mona Sans", "None", null)]);

    /// <summary>Differs from the current set in every way that a file can change between two versions.</summary>
    private static readonly SeedFiles Older = new(
        [new("Bay_01", 1), new("Bay_02", 3), new("Bay_Gone", 2)],
        [
            new("finish", "Surface", OptionControl.Toggle, [new("finish-gloss", "Shiny", [Number("roughness", 0.1m), Number("metalness", 1)], "#FFFFFF")]),
            new("paint", "Paint", OptionControl.Swatch,
            [
                new("paint-gone", "Gone", [Colour(TargetKind.Material, "Body_Paint", "#123456")], "#123456"),
                new("paint-lagoon-blue", "Lagoon blue", [Colour(TargetKind.Material, "Body_Paint", "#0B4F8A")]),
                new("paint-signal-red", "Red", [Colour(TargetKind.Material, "Body_Paint", "#FF0000"), Colour(TargetKind.Wall, "Light_Wall", "#D8232D")], "#FF0000"),
            ]),
            new("group-gone", "Gone", OptionControl.Segmented, [new("finish-matte", "Matte, in another group", [Number("roughness", 0.62m)])]),
        ],
        [
            Porsche with
            {
                Model = "930",
                Variant = "Turbo",
                BasePrice = 1,
                IsPublished = false,
                Bay = "Bay_02", // swaps with the BMW
                Specs = [new("power", "Horsepower", "https://example.com/old", Text: "a lot"), new("doors", "Doors", "https://example.com/old", Number: 2)],
                Views = [new("top", "Above", 10, 70, 5, 1, 50), new("gone", "Gone", 0, 4, 7, 1.1m, 42)],
                Options = [new("paint-gone", 5), new("paint-lagoon-blue", 600, IsDefault: true), new("paint-signal-red", 10), new("finish-matte", 1, IsDefault: true)],
            },
            Bmw with { Bay = "Bay_01", Options = [new("paint-signal-red", 0, IsDefault: true)] },
            Lancia with { Slug = "mazda-rx7-1992", Bay = "Bay_Gone" }, // a car that left
        ],
        [Credit("911", "None", Porsche.Slug), Credit("M3 E30", "None", null), Credit("RX-7", "None", "mazda-rx7-1992")]);

    private readonly string connectionString = server.ConnectionStringFor(TestDatabase.NewName());

    private static CancellationToken Cancel => TestContext.Current.CancellationToken;

    [Fact]
    public async Task An_older_set_followed_by_the_current_one_leaves_the_same_rows_as_the_current_one_alone()
    {
        await LoadAsync(Current);
        var alone = await RowsAsync();
        await EmptyAsync();

        await LoadAsync(Older);
        await LoadAsync(Current);

        alone.Length.ShouldBe(3 + 2 + 4 + 8 + 3 + 3 + 4 + 9 + 3); // the nine tables
        (await RowsAsync()).ShouldBe(alone);
    }

    [Fact]
    public async Task Two_cars_can_swap_their_bays()
    {
        await LoadAsync(Current);

        await LoadAsync(Current with { Cars = [Porsche with { Bay = "Bay_02" }, Bmw with { Bay = "Bay_01" }, Lancia] });

        await using var db = TestDatabase.Open(connectionString);
        (await db.Cars.OrderBy(x => x.Bay!.Sequence).Select(x => x.Make).ToListAsync(Cancel)).ShouldBe(["BMW", "Porsche", "Lancia"]);
    }

    [Fact]
    public async Task Another_option_can_become_the_default()
    {
        await LoadAsync(Current);

        // One car goes from the first paint to the second and the other one back. Whichever row SQL Server gets first,
        // one of the two cars would have two default paints for a moment.
        await LoadAsync(Current with { Cars = [Porsche with { Options = Bmw.Options }, Bmw with { Options = Porsche.Options }, Lancia] });

        await using var db = TestDatabase.Open(connectionString);
        var paints = db.Cars.SelectMany(car => car.Options, (car, offer) => new { car.Make, offer.IsDefault, offer.Option })
            .Where(x => x.IsDefault && x.Option!.Group!.Code == "paint" && x.Make != "Lancia");
        (await paints.ToDictionaryAsync(x => x.Make, x => x.Option!.Code, Cancel))
            .ShouldBe(new Dictionary<string, string> { ["Porsche"] = "paint-lagoon-blue", ["BMW"] = "paint-signal-red" }, ignoreOrder: true);
    }

    [Fact]
    public async Task A_second_run_changes_nothing()
    {
        await LoadAsync(Current);
        var first = await RowsAsync(withIds: true);
        first.ShouldNotBeEmpty();

        await LoadAsync(Current);

        (await RowsAsync(withIds: true)).ShouldBe(first);
    }

    [Fact]
    public async Task Rows_that_stay_keep_their_id_because_saved_builds_point_at_it()
    {
        await LoadAsync(Older);
        var before = await IdsAsync();

        await LoadAsync(Current);

        var after = await IdsAsync();
        foreach (var row in new[] { "Cars porsche-911-turbo-1975", "Cars bmw-m3-1986", "OptionGroups paint", "Options paint-signal-red" })
        {
            after[row].ShouldBe(before[row], row);
        }
    }

    [Fact]
    public async Task An_error_at_the_very_end_changes_nothing()
    {
        await LoadAsync(Older);
        var before = await RowsAsync(withIds: true);

        // Credits are the last table, and this licence does not allow our use.
        await Should.ThrowAsync<DbUpdateException>(() =>
            LoadAsync(Current with { Credits = [Credit("911", "None", Porsche.Slug) with { LicenceCode = "CC-BY-NC-4.0" }] }));

        (await RowsAsync(withIds: true)).ShouldBe(before);
    }

    public async ValueTask InitializeAsync()
    {
        await using var db = TestDatabase.Open(connectionString);
        await db.Database.MigrateAsync();
    }

    public async ValueTask DisposeAsync()
    {
        await using var db = TestDatabase.Open(connectionString);
        await db.Database.EnsureDeletedAsync();
    }

    private static EffectSeed Colour(TargetKind kind, string name, string colour) => new(kind, name, EffectAction.Color, Color: colour);

    private static EffectSeed Number(string property, decimal number) => new(TargetKind.Material, "Body_Paint", EffectAction.Number, property, Number: number);

    private static CreditSeed Credit(string title, string changes, string? car) =>
        new(title, "Somebody", "https://example.com/" + title, "CC-BY-4.0", "https://creativecommons.org/licenses/by/4.0/", changes, new DateOnly(2026, 12, 17), car);

    private async Task LoadAsync(SeedFiles files)
    {
        await using var db = TestDatabase.Open(connectionString);
        await SeedLoader.LoadAsync(db, files);
    }

    private async Task EmptyAsync()
    {
        await DisposeAsync();
        await InitializeAsync();
    }

    /// <summary>
    /// Every column of every row as text, so that a new column is compared without a change here.
    /// The names of other rows stand in place of their Ids, because those depend on what was there before.
    /// </summary>
    private async Task<string[]> RowsAsync(bool withIds = false)
    {
        var nameOf = withIds ? [] : (await IdsAsync()).ToDictionary(x => $"{ColumnFor(x.Key.Split(' ')[0])} {x.Value}", x => x.Key);
        var rows = new List<string>();

        foreach (var table in await QueryAsync("SELECT name FROM sys.tables WHERE name <> '__EFMigrationsHistory'"))
        {
            foreach (var row in await QueryAsync($"SELECT * FROM [{table["name"]}]"))
            {
                var values = row
                    .Where(x => x.Key != "RowVersion" && (withIds || x.Key != "Id"))
                    .Select(x => $"{x.Key}={nameOf.GetValueOrDefault($"{x.Key} {x.Value}", $"{x.Value}")}");
                rows.Add($"{table["name"]}: {string.Join(", ", values)}");
            }
        }

        return [.. rows.Order(StringComparer.Ordinal)];

        static string ColumnFor(string table) => table[..^1] + "Id"; // Cars are named by CarId
    }

    /// <summary>The Ids of the rows that others point at, for example <c>Cars bmw-m3-1986</c>.</summary>
    private async Task<Dictionary<string, object>> IdsAsync()
    {
        var rows = await QueryAsync("""
            SELECT 'Bays ' + AnchorName AS Name, Id FROM Bays UNION ALL SELECT 'Cars ' + Slug, Id FROM Cars
            UNION ALL SELECT 'OptionGroups ' + Code, Id FROM OptionGroups UNION ALL SELECT 'Options ' + Code, Id FROM Options
            """);
        return rows.ToDictionary(x => (string)x["Name"], x => x["Id"]);
    }

    private async Task<List<Dictionary<string, object>>> QueryAsync(string sql)
    {
        await using var connection = new SqlConnection(connectionString);
        await connection.OpenAsync(Cancel);
        await using var command = new SqlCommand(sql, connection);
        await using var reader = await command.ExecuteReaderAsync(Cancel);

        var rows = new List<Dictionary<string, object>>();
        while (await reader.ReadAsync(Cancel))
        {
            rows.Add(Enumerable.Range(0, reader.FieldCount).ToDictionary(reader.GetName, reader.GetValue));
        }

        return rows;
    }
}
