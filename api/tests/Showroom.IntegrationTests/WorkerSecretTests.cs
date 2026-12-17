using System.Net;

namespace Showroom.IntegrationTests;

public class WorkerSecretTests
{
    /// <summary>Needs no database, so it shows only whether the call was let in.</summary>
    private const string AnyAddress = "/api/openapi/v1.json";

    [Theory]
    [InlineData(null)]
    [InlineData("")]
    [InlineData("wrong")]
    [InlineData("Right")]
    [InlineData("right, right")]
    public async Task In_production_a_call_without_the_right_secret_is_refused(string? given)
    {
        await using var app = new ShowroomApp { Environment = "Production", WorkerSecret = "right" };

        var response = await CallAsync(app, AnyAddress, given);

        response.StatusCode.ShouldBe(HttpStatusCode.Forbidden);
        (response.Content.Headers.ContentType?.MediaType).ShouldBe("application/problem+json");
    }

    [Theory]
    [InlineData("/")]
    [InlineData("/api/v1/status")]
    [InlineData("/api/v1/no-such-address")]
    [InlineData("/health/live/more")]
    public async Task In_production_every_address_but_the_health_check_is_protected(string address)
    {
        await using var app = new ShowroomApp { Environment = "Production", WorkerSecret = "right" };

        var response = await CallAsync(app, address, given: null);

        response.StatusCode.ShouldBe(HttpStatusCode.Forbidden);
    }

    [Fact]
    public async Task In_production_the_right_secret_opens_the_door()
    {
        await using var app = new ShowroomApp { Environment = "Production", WorkerSecret = "right" };

        var response = await CallAsync(app, AnyAddress, "right");

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
    }

    [Theory]
    [InlineData(null, null)]
    [InlineData(null, "")]
    [InlineData("", "")]
    [InlineData("", null)]
    [InlineData(null, "guess")]
    public async Task In_production_a_forgotten_setting_refuses_every_call(string? setting, string? given)
    {
        await using var app = new ShowroomApp { Environment = "Production", WorkerSecret = setting };

        var response = await CallAsync(app, AnyAddress, given);

        response.StatusCode.ShouldBe(HttpStatusCode.Forbidden);
    }

    [Fact]
    public async Task An_environment_that_nobody_thought_of_is_protected_too()
    {
        await using var app = new ShowroomApp { Environment = "Staging", WorkerSecret = "right" };

        var response = await CallAsync(app, AnyAddress, given: null);

        response.StatusCode.ShouldBe(HttpStatusCode.Forbidden);
    }

    [Fact]
    public async Task On_a_developers_machine_nothing_is_checked()
    {
        await using var app = new ShowroomApp { Environment = "Development", WorkerSecret = "right" };

        var response = await CallAsync(app, AnyAddress, given: null);

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
    }

    private static async Task<HttpResponseMessage> CallAsync(ShowroomApp app, string address, string? given)
    {
        using var request = new HttpRequestMessage(HttpMethod.Get, address);
        if (given is not null)
        {
            request.Headers.TryAddWithoutValidation("X-Worker-Secret", given);
        }

        return await app.CreateClient().SendAsync(request, TestContext.Current.CancellationToken);
    }
}
