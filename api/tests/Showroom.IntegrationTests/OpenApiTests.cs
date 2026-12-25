using System.Net.Http.Json;
using System.Text.Json.Nodes;

namespace Showroom.IntegrationTests;

public class OpenApiTests
{
    [Fact]
    public async Task The_document_describes_the_status()
    {
        var document = await GetDocumentAsync();

        document["paths"]!["/api/v1/status"]!["get"].ShouldNotBeNull();
        document["components"]!["schemas"]!["DatabaseState"]!["enum"]!.AsArray().Select(value => value!.GetValue<string>())
            .ShouldBe(["ok", "waking", "unreachable"]);
    }

    [Theory]
    [InlineData("get", "/api/v1/status", "getStatus", "200")]
    [InlineData("get", "/api/v1/showroom", "getShowroom", "200", "304", "503")]
    [InlineData("get", "/api/v1/cars/{slug}", "getCar", "200", "304", "404", "503")]
    [InlineData("get", "/api/v1/credits", "getCredits", "200", "304", "503")]
    [InlineData("put", "/api/v1/builds/{id}", "saveBuild", "200", "201", "400", "409", "429", "503")]
    [InlineData("get", "/api/v1/builds/by-code/{shareCode}", "getBuild", "200", "404", "503")]
    public async Task Every_endpoint_has_a_name_and_says_what_it_can_answer(string method, string path, string name, params string[] answers)
    {
        var document = await GetDocumentAsync();

        var endpoint = document["paths"]![path]![method]!;
        endpoint["operationId"]!.GetValue<string>().ShouldBe(name); // the generated client names its function like this
        endpoint["summary"].ShouldNotBeNull();
        endpoint["responses"]!.AsObject().Select(response => response.Key).ShouldBe(answers, ignoreOrder: true);
    }

    [Fact]
    public async Task The_document_uses_the_words_of_the_3D_engine()
    {
        var schemas = (await GetDocumentAsync())["components"]!["schemas"]!;

        // The same as in contract.ts (section 2.5 of the plan).
        Words("TargetKind").ShouldBe(["material", "node", "light", "wall", "slot"]);
        Words("EffectAction").ShouldBe(["color", "texture", "visibility", "intensity", "model-swap", "number"]);
        Words("OptionControl").ShouldBe(["swatch", "segmented", "toggle"]);
        Words("OptionPart").ShouldBe(["paint", "wheels", "light"]);

        IEnumerable<string> Words(string schema) => schemas[schema]!["enum"]!.AsArray().Select(value => value!.GetValue<string>());
    }

    [Fact]
    public async Task A_number_is_a_number_and_not_perhaps_a_text()
    {
        var schemas = (await GetDocumentAsync())["components"]!["schemas"]!;

        schemas["CarCardDto"]!["properties"]!["basePrice"]!["type"]!.ToJsonString().ShouldBe("\"number\"");
        schemas["CarCardDto"]!["properties"]!["year"]!["type"]!.ToJsonString().ShouldBe("\"integer\"");
    }

    [Fact]
    public async Task The_document_has_the_name_of_the_project()
    {
        var document = await GetDocumentAsync();

        document["info"]!["title"]!.GetValue<string>().ShouldBe("Longhall API");
    }

    [Fact]
    public async Task The_document_names_no_server()
    {
        var document = await GetDocumentAsync();

        // The default is the API's internal address, and the browser must never call that one.
        (document["servers"]?.AsArray().Count ?? 0).ShouldBe(0);
    }

    [Fact]
    public async Task The_document_leaves_out_the_health_check()
    {
        var document = await GetDocumentAsync();

        // The Worker does not forward it, so nobody who reads the document could call it.
        document["paths"]!["/health/live"].ShouldBeNull();
    }

    private static async Task<JsonNode> GetDocumentAsync()
    {
        await using var app = new ShowroomApp();

        return (await app.CreateClient().GetFromJsonAsync<JsonNode>("/api/openapi/v1.json", TestContext.Current.CancellationToken))!;
    }
}
