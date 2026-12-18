using System.Net;

namespace Showroom.IntegrationTests;

public class ReferencePageTests
{
    [Fact]
    public async Task The_reference_page_shows_the_document_of_this_API()
    {
        await using var app = new ShowroomApp();

        var page = await app.CreateClient().GetAsync("/api/docs", TestContext.Current.CancellationToken);

        page.StatusCode.ShouldBe(HttpStatusCode.OK);
        (page.Content.Headers.ContentType?.MediaType).ShouldBe("text/html");
        (await page.Content.ReadAsStringAsync(TestContext.Current.CancellationToken)).ShouldContain("api/openapi/v1.json");
    }
}
