using System.Net;

namespace Showroom.IntegrationTests;

public class HealthTests
{
    [Fact]
    public async Task Azure_gets_an_answer_without_a_secret_and_without_a_database()
    {
        await using var app = new ShowroomApp { Environment = "Production", WorkerSecret = "right" };

        var response = await app.CreateClient().GetAsync("/health/live", TestContext.Current.CancellationToken);

        response.StatusCode.ShouldBe(HttpStatusCode.NotFound);
    }
}
