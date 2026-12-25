using Showroom.Api.Data.Seed;

namespace Showroom.UnitTests;

/// <summary>A mistake in a seed file has to stop the loader, and its message has to say where it is.</summary>
public sealed class SeedFilesTests : IDisposable
{
    private const string Car = """
        {
          "slug": "bmw-m3-1986", "make": "BMW", "model": "M3", "year": 1986, "wallText": "M3", "blurb": "Built to race.",
          "basePrice": 92000, "assetFolder": "bmw-m3-1986/v1", "isPublished": true, "specs": [], "options": [],
          "views": [{ "code": "side", "label": "Side", "azimuthDeg": 0, "elevationDeg": 4, "distanceM": 7, "targetHeightM": 1.1, "fovDeg": 42 }]
        }
        """;

    private const string Rims = """
        [{ "code": "rims", "label": "Rims", "control": "segmented", "part": "wheels", "shownIn": ["side"], "options": [] }]
        """;

    private readonly DirectoryInfo folder = Directory.CreateTempSubdirectory("longhall-seed-");

    public SeedFilesTests()
    {
        Write("bays.json", """[{ "anchorName": "Bay_01", "sequence": 1 }]""");
        Write("option-groups.json", Rims);
        Write("credits.json", "[]");
        Write("cars/bmw-m3-1986.json", Car);
    }

    [Fact]
    public void Every_file_in_the_folder_cars_is_a_car()
    {
        Write("cars/audi-r8-2015.json", Car.Replace("bmw-m3-1986", "audi-r8-2015"));

        SeedFiles.Read(folder.FullName).Cars.Select(x => x.Slug).ShouldBe(["audi-r8-2015", "bmw-m3-1986"]);
    }

    [Theory]
    [InlineData("a misspelt field", "\"wallText\"", "\"walText\"", "walText")]
    [InlineData("a missing field", "\"basePrice\": 92000,", "", "basePrice")]
    [InlineData("an empty field", "\"blurb\": \"Built to race.\"", "\"blurb\": null", "blurb")]
    [InlineData("a field that is there twice", "\"specs\": []", "\"specs\": [], \"specs\": []", "specs")]
    public void A_mistake_in_a_car_names_the_file_and_the_field(string what, string right, string wrong, string field)
    {
        Write("cars/bmw-m3-1986.json", Car.Replace(right, wrong));

        var error = Should.Throw<InvalidDataException>(() => SeedFiles.Read(folder.FullName), what);

        error.Message.ShouldContain("bmw-m3-1986.json");
        error.Message.ShouldContain(field, Case.Sensitive);
    }

    [Theory]
    [InlineData("a control that the panel does not have", "\"segmented\"", "\"slider\"", "control")]
    [InlineData("a control as a number", "\"segmented\"", "1", "control")]
    [InlineData("a part that the panel does not have", "\"wheels\"", "\"engine\"", "part")]
    [InlineData("a part as a number", "\"wheels\"", "1", "part")]
    [InlineData("no part", "\"part\": \"wheels\",", "", "part")]
    [InlineData("no views", "\"shownIn\": [\"side\"],", "", "shownIn")]
    public void A_mistake_in_a_group_names_the_file_and_the_field(string what, string right, string wrong, string field)
    {
        Write("option-groups.json", Rims.Replace(right, wrong));

        var error = Should.Throw<InvalidDataException>(() => SeedFiles.Read(folder.FullName), what);

        error.Message.ShouldContain("option-groups.json");
        error.Message.ShouldContain(field, Case.Sensitive);
    }

    [Theory]
    [InlineData("a view that the car does not have", "[\"side\", \"underneath\"]", "underneath")]
    [InlineData("a view in capitals", "[\"Side\"]", "Side")]
    [InlineData("an empty place in the list", "[null]", "")]
    public void A_group_is_shown_only_in_views_that_every_published_car_has(string what, string views, string named)
    {
        Write("option-groups.json", Rims.Replace("[\"side\"]", views));

        var error = Should.Throw<InvalidDataException>(() => SeedFiles.Read(folder.FullName), what);

        error.Message.ShouldBe($"option-groups.json: the group 'rims' names the view '{named}', which the car 'bmw-m3-1986' does not have.");
    }

    [Fact]
    public void A_car_that_is_not_published_yet_may_lack_a_view()
    {
        Write("cars/audi-r8-2015.json", Car.Replace("bmw-m3-1986", "audi-r8-2015").Replace("\"isPublished\": true", "\"isPublished\": false").Replace("\"side\"", "\"front\""));

        Should.NotThrow(() => SeedFiles.Read(folder.FullName));
    }

    [Fact]
    public void A_group_that_no_view_shows_is_refused()
    {
        Write("option-groups.json", Rims.Replace("[\"side\"]", "[]"));

        Should.Throw<InvalidDataException>(() => SeedFiles.Read(folder.FullName)).Message.ShouldBe("option-groups.json: no view shows the group 'rims'.");
    }

    public void Dispose() => folder.Delete(recursive: true);

    private void Write(string name, string json)
    {
        var path = Path.Combine(folder.FullName, name);
        Directory.CreateDirectory(Path.GetDirectoryName(path)!);
        File.WriteAllText(path, json);
    }
}
