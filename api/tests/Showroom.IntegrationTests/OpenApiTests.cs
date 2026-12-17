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
