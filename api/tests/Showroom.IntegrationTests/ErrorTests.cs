using System.Net;

namespace Showroom.IntegrationTests;

public class ErrorTests
{
    [Fact]
    public async Task An_unknown_address_is_answered_in_the_standard_error_format()
    {
        await using var app = new ShowroomApp();

        var response = await app.CreateClient().GetAsync("/api/v1/no-such-address", TestContext.Current.CancellationToken);

        response.StatusCode.ShouldBe(HttpStatusCode.NotFound);
        (response.Content.Headers.ContentType?.MediaType).ShouldBe("application/problem+json");
    }
}
