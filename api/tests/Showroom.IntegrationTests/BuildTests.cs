using System.Net;
using System.Net.Http.Json;
using System.Text;
using System.Text.Json.Nodes;
using Microsoft.AspNetCore.TestHost;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Showroom.Api.Builds;
using Showroom.Api.Data.Seed;
using static Showroom.IntegrationTests.TestCatalogue;

namespace Showroom.IntegrationTests;

/// <summary>Saving a build and opening it again (section 2.7 of the plan).</summary>
public sealed class BuildTests(TestDatabase database) : IClassFixture<TestDatabase>, IAsyncLifetime
{
    /// <summary>The Porsche in Lagoon blue and matte, seen from the side.</summary>
    private const string BluePorsche = """
        { "carSlug": "porsche-911-turbo-1975", "optionCodes": ["paint-lagoon-blue", "finish-matte"], "viewCode": "side" }
        """;

    private readonly ShowroomApp app = new() { ConnectionString = database.ConnectionString };
    private readonly Guid id = Guid.NewGuid();

    private static CancellationToken Cancel => TestContext.Current.CancellationToken;

    [Fact]
    public async Task A_build_is_saved_with_the_prices_of_the_server()
    {
        var answer = await SaveAsync(BluePorsche);

        answer.StatusCode.ShouldBe(HttpStatusCode.Created);
        var build = await JsonOf(answer);
        var code = build["shareCode"]!.GetValue<string>();
        ShareCode.Read(code).ShouldBe(code);
        (answer.Headers.Location?.ToString()).ShouldBe($"/api/v1/builds/by-code/{code}");
        build["savedAtUtc"]!.GetValue<string>().ShouldEndWith("Z"); // or the browser takes it for its own time
        build["savedAtUtc"]!.GetValue<DateTime>().ShouldBe(DateTime.UtcNow, TimeSpan.FromMinutes(1));

        build["shareCode"] = build["savedAtUtc"] = null;
        JsonNode.DeepEquals(build, JsonNode.Parse("""
            {
              "shareCode": null, "carSlug": "porsche-911-turbo-1975", "viewCode": "side",
              "lines": [
                { "groupCode": "paint", "optionCode": "paint-lagoon-blue", "label": "Lagoon blue", "price": 650 },
                { "groupCode": "finish", "optionCode": "finish-matte", "label": "Matte", "price": 2100 }
              ],
              "basePrice": 148000, "totalPrice": 150750, "savedAtUtc": null
            }
            """)).ShouldBeTrue(build.ToString());
    }

    [Fact]
    public async Task A_group_left_out_gets_the_default_of_the_car()
    {
        var build = await JsonOf(await SaveAsync("""{ "carSlug": "bmw-m3-1986", "optionCodes": [], "viewCode": "side" }"""));

        Codes(build).ShouldBe(["paint-lagoon-blue", "finish-gloss"]);
        build["totalPrice"]!.GetValue<decimal>().ShouldBe(92_650);
    }

    [Fact]
    public async Task A_price_in_the_request_counts_for_nothing()
    {
        var build = await JsonOf(await SaveAsync("""
            { "carSlug": "porsche-911-turbo-1975", "optionCodes": ["finish-matte"], "viewCode": "side", "totalPrice": 1, "basePrice": 1, "price": 1 }
            """));

        build["totalPrice"]!.GetValue<decimal>().ShouldBe(150_100);
    }

    [Fact]
    public async Task The_same_build_sent_twice_is_stored_once()
    {
        var first = await SaveAsync(BluePorsche);
        var second = await SaveAsync(BluePorsche);

        second.StatusCode.ShouldBe(HttpStatusCode.OK);
        (await BodyOf(second)).ShouldBe(await BodyOf(first));
        (await StoredAsync()).ShouldBe(1);
    }

    [Fact]
    public async Task The_same_build_sent_many_times_at_once_is_stored_once()
    {
        var answers = await Task.WhenAll(Enumerable.Range(0, 8).Select(_ => SaveAsync(BluePorsche)));

        answers.Select(answer => answer.StatusCode).Order().ShouldBe([.. Enumerable.Repeat(HttpStatusCode.OK, 7), HttpStatusCode.Created]);
        (await Task.WhenAll(answers.Select(BodyOf))).Distinct().ShouldHaveSingleItem();
        (await StoredAsync()).ShouldBe(1);
    }

    [Theory]
    [InlineData("another paint", """{ "carSlug": "porsche-911-turbo-1975", "optionCodes": ["paint-signal-red", "finish-matte"], "viewCode": "side" }""")]
    [InlineData("a group left out, which would get its default", """{ "carSlug": "porsche-911-turbo-1975", "optionCodes": ["paint-lagoon-blue"], "viewCode": "side" }""")]
    [InlineData("another view", """{ "carSlug": "porsche-911-turbo-1975", "optionCodes": ["paint-lagoon-blue", "finish-matte"], "viewCode": "top" }""")]
    [InlineData("another car", """{ "carSlug": "bmw-m3-1986", "optionCodes": ["paint-lagoon-blue"], "viewCode": "side" }""")]
    public async Task The_same_id_with_other_content_is_refused(string what, string other)
    {
        var first = await SaveAsync(BluePorsche);

        var second = await SaveAsync(other);

        second.StatusCode.ShouldBe(HttpStatusCode.Conflict, what);
        (second.Content.Headers.ContentType?.MediaType).ShouldBe("application/problem+json");
        (await BodyOf(await SaveAsync(BluePorsche))).ShouldBe(await BodyOf(first), "the stored build stays as it was");
    }

    [Fact]
    public async Task A_default_that_is_named_is_the_same_build_as_one_that_is_left_out()
    {
        await SaveAsync("""{ "carSlug": "porsche-911-turbo-1975", "optionCodes": ["paint-lagoon-blue"], "viewCode": "side" }""");

        var second = await SaveAsync("""{ "carSlug": "porsche-911-turbo-1975", "optionCodes": ["finish-gloss", "paint-lagoon-blue"], "viewCode": "side" }""");

        second.StatusCode.ShouldBe(HttpStatusCode.OK);
    }

    [Theory]
    [InlineData("carSlug", "lada-niva-1977", """{ "carSlug": "lada-niva-1977", "optionCodes": [], "viewCode": "side" }""")]
    [InlineData("carSlug", "lancia-delta-integrale-1993", """{ "carSlug": "lancia-delta-integrale-1993", "optionCodes": [], "viewCode": "side" }""")] // not published
    [InlineData("optionCodes", "finish-matte", """{ "carSlug": "bmw-m3-1986", "optionCodes": ["finish-matte"], "viewCode": "side" }""")]
    [InlineData("optionCodes", "paint-lagoon-blue", """{ "carSlug": "bmw-m3-1986", "optionCodes": ["paint-signal-red", "paint-lagoon-blue"], "viewCode": "side" }""")]
    [InlineData("viewCode", "top", """{ "carSlug": "bmw-m3-1986", "optionCodes": [], "viewCode": "top" }""")]
    public async Task What_the_car_cannot_have_is_named_and_not_stored(string field, string named, string request)
    {
        var answer = await SaveAsync(request);

        answer.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        var errors = (await JsonOf(answer))["errors"]!.AsObject().ShouldHaveSingleItem();
        errors.Key.ShouldBe(field);
        errors.Value!.AsArray().ShouldHaveSingleItem()!.GetValue<string>().ShouldContain(named);
        (await StoredAsync()).ShouldBe(0);
    }

    [Theory]
    [InlineData("no car", """{ "optionCodes": [], "viewCode": "side" }""")]
    [InlineData("an empty car", """{ "carSlug": "", "optionCodes": [], "viewCode": "side" }""")]
    [InlineData("no options", """{ "carSlug": "bmw-m3-1986", "viewCode": "side" }""")]
    [InlineData("a null among the options", """{ "carSlug": "bmw-m3-1986", "optionCodes": [null], "viewCode": "side" }""")]
    [InlineData("more options than any car has groups", """
        { "carSlug": "bmw-m3-1986", "viewCode": "side", "optionCodes": ["1","2","3","4","5","6","7","8","9","10","11","12","13","14","15","16","17","18","19","20","21"] }
        """)]
    [InlineData("a number for a text", """{ "carSlug": 1, "optionCodes": [], "viewCode": "side" }""")]
    [InlineData("no JSON", "side")]
    [InlineData("nothing", "")]
    public async Task A_request_that_makes_no_sense_is_refused(string what, string request)
    {
        // On a developer's machine ASP.NET Core throws for some of these, to show the mistake in the log.
        await using var online = new ShowroomApp { ConnectionString = database.ConnectionString, Environment = "Production", WorkerSecret = "right" };

        var answer = await SaveAsync(request, online);

        answer.StatusCode.ShouldBe(HttpStatusCode.BadRequest, what);
        (answer.Content.Headers.ContentType?.MediaType).ShouldBe("application/problem+json", what);
        (await StoredAsync()).ShouldBe(0);
    }

    [Fact]
    public async Task An_id_that_is_no_GUID_is_no_address()
    {
        var answer = await SaveAsync(BluePorsche, address: "/api/v1/builds/17");

        answer.StatusCode.ShouldBe(HttpStatusCode.NotFound);
    }

    [Fact]
    public async Task A_repeat_gets_its_build_also_when_the_car_has_left_the_showroom_meanwhile()
    {
        var first = await SaveAsync(BluePorsche);
        await LoadAsync(Current with { Cars = [Porsche with { IsPublished = false }, Bmw, Lancia] });

        var second = await SaveAsync(BluePorsche);

        second.StatusCode.ShouldBe(HttpStatusCode.OK);
        (await BodyOf(second)).ShouldBe(await BodyOf(first));
    }

    [Fact]
    public async Task A_share_code_that_exists_already_is_replaced_by_another()
    {
        var codes = new Queue<string>(["7kq2m9xt", "7kq2m9xt", "7kq2m9xt", "abcdefgh"]);
        await using var unlucky = app.WithWebHostBuilder(host => host.ConfigureTestServices(services => services.AddSingleton<NewShareCode>(codes.Dequeue)));
        var page = unlucky.CreateClient();

        var first = await page.PutAsync($"/api/v1/builds/{Guid.NewGuid()}", Body(BluePorsche), Cancel);
        var second = await page.PutAsync($"/api/v1/builds/{Guid.NewGuid()}", Body(BluePorsche), Cancel);

        (await JsonOf(first))["shareCode"]!.GetValue<string>().ShouldBe("7kq2m9xt");
        second.StatusCode.ShouldBe(HttpStatusCode.Created);
        (await JsonOf(second))["shareCode"]!.GetValue<string>().ShouldBe("abcdefgh");
    }

    [Fact]
    public async Task A_saved_build_opens_by_its_code()
    {
        var saved = await SaveAsync(BluePorsche);

        var opened = await app.CreateClient().GetAsync(saved.Headers.Location, Cancel);

        opened.StatusCode.ShouldBe(HttpStatusCode.OK);
        (await BodyOf(opened)).ShouldBe(await BodyOf(saved));
    }

    [Fact]
    public async Task A_code_opens_its_build_also_in_capitals_and_with_the_full_stop_of_a_sentence()
    {
        var saved = await SaveAsync(BluePorsche);
        var code = (await JsonOf(saved))["shareCode"]!.GetValue<string>();

        var opened = await app.CreateClient().GetAsync($"/api/v1/builds/by-code/{code.ToUpperInvariant()}.", Cancel);

        opened.StatusCode.ShouldBe(HttpStatusCode.OK);
        (await JsonOf(opened))["shareCode"]!.GetValue<string>().ShouldBe(code);
    }

    [Fact]
    public async Task A_later_price_change_leaves_a_saved_build_as_it_was()
    {
        var saved = await SaveAsync(BluePorsche);
        await LoadAsync(Current with
        {
            Cars =
            [
                Porsche with
                {
                    BasePrice = 160_000,
                    Options = [new("paint-signal-red", 0), new("paint-lagoon-blue", 900, IsDefault: true), new("finish-gloss", 0, IsDefault: true), new("finish-matte", 2_500)],
                },
                Bmw,
                Lancia,
            ],
        });

        var opened = await app.CreateClient().GetAsync(saved.Headers.Location, Cancel);

        (await BodyOf(opened)).ShouldBe(await BodyOf(saved));
        (await JsonOf(await SaveAsync(BluePorsche, address: $"/api/v1/builds/{Guid.NewGuid()}")))["totalPrice"]!.GetValue<decimal>().ShouldBe(163_400);
    }

    [Fact]
    public async Task A_build_opens_also_when_its_car_has_been_taken_down()
    {
        var saved = await SaveAsync(BluePorsche);
        await LoadAsync(Current with { Cars = [Porsche with { IsPublished = false }, Bmw, Lancia] });

        var opened = await app.CreateClient().GetAsync(saved.Headers.Location, Cancel);

        // The page knows which cars stand in the hall, and says that this one is gone.
        opened.StatusCode.ShouldBe(HttpStatusCode.OK);
        (await JsonOf(opened))["carSlug"]!.GetValue<string>().ShouldBe("porsche-911-turbo-1975");
    }

    [Theory]
    [InlineData("zzzzzzzz", true)] // could be one
    [InlineData("7kq2m9x0", false)] // no code has a zero
    [InlineData("short", false)]
    [InlineData("far-too-long-for-a-code", false)]
    public async Task An_unknown_code_is_not_found(string code, bool looksItUp)
    {
        using var page = app.CreateClient();
        page.DefaultRequestHeaders.Accept.ParseAdd("application/json"); // as the page asks, which then looks at the type of the answer

        var answer = await page.GetAsync($"/api/v1/builds/by-code/{code}", Cancel);

        answer.StatusCode.ShouldBe(HttpStatusCode.NotFound);
        (answer.Content.Headers.ContentType?.MediaType).ShouldBe("application/problem+json");
        (app.Connection.Opened > 0).ShouldBe(looksItUp, "what cannot be a code need not wake the database");
    }

    [Fact]
    public async Task An_option_that_a_saved_build_uses_cannot_leave_the_seed_files()
    {
        var saved = await SaveAsync(BluePorsche);

        await Should.ThrowAsync<Exception>(() => LoadAsync(Current with
        {
            Cars = [Porsche with { BasePrice = 1, Options = [new("paint-signal-red", 0, IsDefault: true), new("finish-gloss", 0, IsDefault: true)] }, Bmw, Lancia],
        }));

        // Nothing has changed: neither the build nor the price that stood in the same files.
        (await BodyOf(await app.CreateClient().GetAsync(saved.Headers.Location, Cancel))).ShouldBe(await BodyOf(saved));
        await using var db = database.Open();
        (await db.Cars.Where(car => car.Slug == Porsche.Slug).Select(car => car.BasePrice).SingleAsync(Cancel)).ShouldBe(148_000);
    }

    /// <summary>The tests of this class share one database, so each starts without builds.</summary>
    public async ValueTask InitializeAsync()
    {
        await using var db = database.Open();
        await db.Builds.ExecuteDeleteAsync(Cancel);
        await SeedLoader.LoadAsync(db, Current);
    }

    public ValueTask DisposeAsync() => app.DisposeAsync();

    private static IEnumerable<string> Codes(JsonNode build) => build["lines"]!.AsArray().Select(line => line!["optionCode"]!.GetValue<string>());

    private static StringContent Body(string json) => new(json, Encoding.UTF8, "application/json");

    private static Task<string> BodyOf(HttpResponseMessage answer) => answer.Content.ReadAsStringAsync(Cancel);

    private static async Task<JsonNode> JsonOf(HttpResponseMessage answer) => (await answer.Content.ReadFromJsonAsync<JsonNode>(Cancel))!;

    private async Task<HttpResponseMessage> SaveAsync(string request, ShowroomApp? to = null, string? address = null)
    {
        using var message = new HttpRequestMessage(HttpMethod.Put, address ?? $"/api/v1/builds/{id}") { Content = Body(request) };
        message.Headers.Add("X-Worker-Secret", "right");
        return await (to ?? app).CreateClient().SendAsync(message, Cancel);
    }

    private async Task<int> StoredAsync()
    {
        await using var db = database.Open();
        return await db.Builds.CountAsync(Cancel);
    }

    private async Task LoadAsync(SeedFiles files)
    {
        await using var db = database.Open();
        await SeedLoader.LoadAsync(db, files);
    }
}
