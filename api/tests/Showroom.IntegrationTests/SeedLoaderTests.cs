using Microsoft.Data.SqlClient;
using Microsoft.EntityFrameworkCore;
using Showroom.Api.Data;
using Showroom.Api.Data.Seed;
using static Showroom.IntegrationTests.TestCatalogue;

namespace Showroom.IntegrationTests;

/// <summary>The loader makes the tables equal to the files, whatever was in them before.</summary>
public sealed class SeedLoaderTests(SqlServer server) : IAsyncLifetime
{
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
    public async Task Two_bays_can_swap_their_numbers()
    {
        await LoadAsync(Current);

        await LoadAsync(Current with { Bays = [new("Bay_01", 2), new("Bay_02", 1), new("Bay_03", 3)] });

        await using var db = TestDatabase.Open(connectionString);
        (await db.Bays.OrderBy(x => x.Sequence).Select(x => x.AnchorName).ToListAsync(Cancel)).ShouldBe(["Bay_02", "Bay_01", "Bay_03"]);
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
    public async Task One_context_can_load_twice()
    {
        await using var db = TestDatabase.Open(connectionString);
        await SeedLoader.LoadAsync(db, Older);

        await SeedLoader.LoadAsync(db, Current);

        (await db.Cars.AsNoTracking().OrderBy(x => x.Slug).Select(x => x.Make).ToListAsync(Cancel)).ShouldBe(["BMW", "Lancia", "Porsche"]);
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
