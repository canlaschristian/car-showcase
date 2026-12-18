using Showroom.Api.Data.Seed;

namespace Showroom.UnitTests;

/// <summary>A mistake in a seed file has to stop the loader, and its message has to say where it is.</summary>
public sealed class SeedFilesTests : IDisposable
{
    private const string Car = """
        {
          "slug": "bmw-m3-1986", "make": "BMW", "model": "M3", "year": 1986, "wallText": "M3", "blurb": "Built to race.",
          "basePrice": 92000, "assetFolder": "bmw-m3-1986/v1", "isPublished": true, "specs": [], "views": [], "options": []
        }
        """;

    private readonly DirectoryInfo folder = Directory.CreateTempSubdirectory("longhall-seed-");

    public SeedFilesTests()
    {
        Write("bays.json", """[{ "anchorName": "Bay_01", "sequence": 1 }]""");
        Write("option-groups.json", """[{ "code": "rims", "label": "Rims", "control": "segmented", "options": [] }]""");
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
    [InlineData("\"slider\"")]
    [InlineData("1")]
    public void A_control_that_the_panel_does_not_have_is_refused(string control)
    {
        Write("option-groups.json", $$"""[{ "code": "rims", "label": "Rims", "control": {{control}}, "options": [] }]""");

        Should.Throw<InvalidDataException>(() => SeedFiles.Read(folder.FullName)).Message.ShouldContain("option-groups.json");
    }

    public void Dispose() => folder.Delete(recursive: true);

    private void Write(string name, string json)
    {
        var path = Path.Combine(folder.FullName, name);
        Directory.CreateDirectory(Path.GetDirectoryName(path)!);
        File.WriteAllText(path, json);
    }
}
