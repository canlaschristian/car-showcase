using System.Net;
using System.Text.Json.Nodes;
using Showroom.Api.Data.Seed;
using static Showroom.IntegrationTests.TestCatalogue;

namespace Showroom.IntegrationTests;

/// <summary>The three answers that the catalogue file holds too (section 2.7 of the plan).</summary>
public sealed class CatalogueTests(TestDatabase database) : IClassFixture<TestDatabase>, IAsyncLifetime
{
    private const string BmwCard = """
        {
          "slug": "bmw-m3-1986", "make": "BMW", "model": "M3", "variant": "E30", "year": 1986, "wallText": "M3", "blurb": "Built to race.",
          "basePrice": 92000, "assetFolder": "bmw-m3-1986/v1",
          "headline": [{ "key": "power", "label": "Power", "number": 200, "text": null, "unit": "PS", "sourceUrl": "https://example.com/m3" }]
        }
        """;

    private readonly ShowroomApp app = new() { ConnectionString = database.ConnectionString };

    [Fact]
    public async Task The_showroom_has_the_published_cars_in_the_order_of_their_bays()
    {
        await GetAsync("/api/v1/showroom", $$"""
            {
              "bays": [
                { "anchor": "Bay_01", "sequence": 1, "car": {
                  "slug": "porsche-911-turbo-1975", "make": "Porsche", "model": "911 Turbo 3.0", "variant": null, "year": 1975, "wallText": "911 TURBO",
                  "blurb": "Turbocharged.", "basePrice": 148000, "assetFolder": "porsche-911-turbo-1975/v1",
                  "headline": [{ "key": "power", "label": "Power", "number": 260, "text": null, "unit": "PS", "sourceUrl": "https://example.com/911" }]
                } },
                { "anchor": "Bay_02", "sequence": 2, "car": {{BmwCard}} }
              ]
            }
            """);
    }

    [Fact]
    public async Task A_car_comes_with_everything_that_the_configurator_needs()
    {
        await GetAsync("/api/v1/cars/bmw-m3-1986", $$"""
            {
              "card": {{BmwCard}},
              "specs": [{ "key": "power", "label": "Power", "number": 200, "text": null, "unit": "PS", "sourceUrl": "https://example.com/m3" }],
              "views": [{ "code": "side", "label": "Side", "shortLabel": "S", "azimuthDeg": 0, "elevationDeg": 4, "distanceM": 7, "targetHeightM": 1.1, "fovDeg": 42, "alongM": 1.28 }],
              "optionGroups": [
                { "code": "paint", "label": "Paint", "shortLabel": null, "control": "swatch", "part": "paint", "shownIn": ["side", "top"], "hiddenHint": null, "options": [
                  { "code": "paint-signal-red", "label": "Signal red", "swatchHex": "#B5121B", "price": 0, "isDefault": false, "effects": [
                    { "targetKind": "material", "targetName": "Body_Paint", "action": "color", "property": null, "color": "#B5121B", "number": null, "assetPath": null },
                    { "targetKind": "wall", "targetName": "Light_Wall", "action": "color", "property": null, "color": "#D8232D", "number": null, "assetPath": null }
                  ] },
                  { "code": "paint-lagoon-blue", "label": "Lagoon blue", "swatchHex": "#0B4F8A", "price": 650, "isDefault": true, "effects": [
                    { "targetKind": "material", "targetName": "Body_Paint", "action": "color", "property": null, "color": "#0B4F8A", "number": null, "assetPath": null },
                    { "targetKind": "wall", "targetName": "Light_Wall", "action": "color", "property": null, "color": "#1E78D2", "number": null, "assetPath": null }
                  ] }
                ] },
                { "code": "finish", "label": "Finish", "shortLabel": "Shine", "control": "segmented", "part": "light", "shownIn": ["side"], "hiddenHint": "on the doors", "options": [
                  { "code": "finish-gloss", "label": "Gloss", "swatchHex": null, "price": 0, "isDefault": true, "effects": [
                    { "targetKind": "material", "targetName": "Body_Paint", "action": "number", "property": "roughness", "color": null, "number": 0.35, "assetPath": null },
                    { "targetKind": "material", "targetName": "Body_Paint", "action": "number", "property": "clearcoat", "color": null, "number": 1, "assetPath": null }
                  ] }
                ] }
              ]
            }
            """);
    }

    [Fact]
    public async Task The_lists_of_a_car_keep_the_order_of_the_seed_file()
    {
        var car = await GetAsync("/api/v1/cars/porsche-911-turbo-1975");

        Keys(car["specs"], "key").ShouldBe(["power", "engine"]);
        Keys(car["views"], "code").ShouldBe(["top", "side"]);
        Keys(car["optionGroups"], "code").ShouldBe(["paint", "finish"]);
        Keys(car["optionGroups"]![0]!["options"], "code").ShouldBe(["paint-signal-red", "paint-lagoon-blue"]);
        car["specs"]![1]!["text"]!.GetValue<string>().ShouldBe("3.0 flat six, turbo");
    }

    [Fact]
    public async Task The_showroom_follows_the_bays_when_two_cars_swap_places()
    {
        await LoadAsync(Current with { Cars = [Porsche with { Bay = "Bay_02" }, Bmw with { Bay = "Bay_01" }, Lancia] });

        var showroom = await GetAsync("/api/v1/showroom");

        showroom["bays"]!.AsArray().Select(bay => $"{bay!["anchor"]} {bay["car"]!["make"]}").ShouldBe(["Bay_01 BMW", "Bay_02 Porsche"]);
    }

    [Theory]
    [InlineData("ferrari-f40-1987", "a car that does not exist")]
    [InlineData("lancia-delta-integrale-1993", "a car that is not published")]
    public async Task Other_cars_are_not_found(string slug, string what)
    {
        using var page = app.CreateClient();
        page.DefaultRequestHeaders.Accept.ParseAdd("application/json"); // as the page asks, which then looks at the type of the answer

        var response = await page.GetAsync($"/api/v1/cars/{slug}", TestContext.Current.CancellationToken);

        response.StatusCode.ShouldBe(HttpStatusCode.NotFound, what);
        (response.Content.Headers.ContentType?.MediaType).ShouldBe("application/problem+json");
    }

    [Fact]
    public async Task The_credits_name_everybody_whose_work_the_site_shows()
    {
        // The Lancia is not published, so its model is not on the site. The others come into an empty table out of order.
        await LoadAsync(Current with { Credits = [] });
        await LoadAsync(Current with { Credits = [Current.Credits[2], Credit("Delta", "None", Lancia.Slug), Current.Credits[1], Current.Credits[0]] });

        await GetAsync("/api/v1/credits", """
            [
              { "carSlug": "porsche-911-turbo-1975", "title": "911", "author": "Somebody", "sourceUrl": "https://example.com/911",
                "licence": "CC-BY-4.0", "licenceUrl": "https://creativecommons.org/licenses/by/4.0/", "changesMade": "Porsche AG owns the design." },
              { "carSlug": "bmw-m3-1986", "title": "M3 E30", "author": "Somebody", "sourceUrl": "https://example.com/M3 E30",
                "licence": "CC-BY-4.0", "licenceUrl": "https://creativecommons.org/licenses/by/4.0/", "changesMade": "None" },
              { "carSlug": null, "title": "Mona Sans", "author": "Somebody", "sourceUrl": "https://example.com/Mona Sans",
                "licence": "CC-BY-4.0", "licenceUrl": "https://creativecommons.org/licenses/by/4.0/", "changesMade": "None" }
            ]
            """);
    }

    [Fact]
    public async Task A_paint_that_was_added_only_to_the_seed_files_shows_up()
    {
        var paint = Current.OptionGroups[0];
        var green = new OptionSeed("paint-forest-green", "Forest green", paint.Options[0].Effects, "#1F4D2B");
        await LoadAsync(Current with
        {
            OptionGroups = [paint with { Options = [.. paint.Options, green] }, Current.OptionGroups[1]],
            Cars = [Porsche with { Options = [.. Porsche.Options, new("paint-forest-green", 400)] }, Bmw, Lancia],
        });

        var car = await GetAsync("/api/v1/cars/porsche-911-turbo-1975");

        var option = car["optionGroups"]![0]!["options"]!.AsArray().Single(x => x!["code"]!.GetValue<string>() == "paint-forest-green")!;
        option["label"]!.GetValue<string>().ShouldBe("Forest green");
        option["price"]!.GetValue<decimal>().ShouldBe(400);
    }

    /// <summary>The older set first, because then the Ids are in another order than the lists, and a missing sort shows.</summary>
    public async ValueTask InitializeAsync()
    {
        await LoadAsync(Older);
        await LoadAsync(Current);
    }

    public ValueTask DisposeAsync() => app.DisposeAsync();

    private static IEnumerable<string> Keys(JsonNode? list, string name) => list!.AsArray().Select(x => x![name]!.GetValue<string>());

    private async Task LoadAsync(SeedFiles files)
    {
        await using var db = database.Open();
        await SeedLoader.LoadAsync(db, files);
    }

    private async Task<JsonNode> GetAsync(string address, string? expected = null)
    {
        var response = await app.CreateClient().GetAsync(address, TestContext.Current.CancellationToken);
        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        (response.Content.Headers.ContentType?.MediaType).ShouldBe("application/json");

        var answer = JsonNode.Parse(await response.Content.ReadAsStringAsync(TestContext.Current.CancellationToken))!;
        if (expected is not null)
        {
            JsonNode.DeepEquals(answer, JsonNode.Parse(expected)).ShouldBeTrue(answer.ToString());
        }

        return answer;
    }
}
