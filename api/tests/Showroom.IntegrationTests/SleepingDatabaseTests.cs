using System.Net;
using System.Net.Http.Json;
using System.Text.Json.Nodes;
using Showroom.Api.Data.Seed;

namespace Showroom.IntegrationTests;

/// <summary>The free database sleeps most of the time. The caller has to learn whether waiting helps.</summary>
public sealed class SleepingDatabaseTests(TestDatabase database) : IClassFixture<TestDatabase>, IAsyncLifetime
{
    private const int WakingUp = 40613;
    private const int AllowanceUsedUp = 42119;

    private readonly ShowroomApp app = new() { ConnectionString = database.ConnectionString };

    private static CancellationToken Cancel => TestContext.Current.CancellationToken;

    [Theory]
    [InlineData("/api/v1/showroom")]
    [InlineData("/api/v1/cars/bmw-m3-1986")]
    [InlineData("/api/v1/credits")]
    public async Task While_it_wakes_up_the_caller_shall_try_again_in_ten_seconds(string address)
    {
        using var page = app.CreateClient();
        page.DefaultRequestHeaders.Accept.ParseAdd("application/json"); // as the page asks, which then looks at the type of the answer

        app.Connection.Error = WakingUp;
        var asleep = await page.GetAsync(address, Cancel);

        app.Connection.Error = null;
        var awake = await page.GetAsync(address, Cancel);

        asleep.StatusCode.ShouldBe(HttpStatusCode.ServiceUnavailable);
        (asleep.Headers.RetryAfter?.Delta).ShouldBe(TimeSpan.FromSeconds(10));
        (await TitleAsync(asleep)).ShouldBe("The database is waking up.");
        awake.StatusCode.ShouldBe(HttpStatusCode.OK); // the cache did not keep the error
    }

    [Fact]
    public async Task When_the_free_amount_of_the_month_is_used_up_trying_again_is_pointless()
    {
        app.Connection.Error = AllowanceUsedUp;

        var answer = await app.CreateClient().GetAsync("/api/v1/showroom", Cancel);

        answer.StatusCode.ShouldBe(HttpStatusCode.ServiceUnavailable);
        answer.Headers.RetryAfter.ShouldBeNull();
        (await TitleAsync(answer)).ShouldBe("The free database has used up this month's allowance.");
    }

    [Fact]
    public async Task A_build_that_was_sent_while_it_wakes_up_is_saved_by_the_same_request_later()
    {
        var address = $"/api/v1/builds/{Guid.NewGuid()}";
        var build = new { carSlug = "bmw-m3-1986", optionCodes = new[] { "paint-signal-red" }, viewCode = "side" };
        using var page = app.CreateClient();

        app.Connection.Error = WakingUp;
        var asleep = await page.PutAsJsonAsync(address, build, Cancel);

        app.Connection.Error = null;
        var awake = await page.PutAsJsonAsync(address, build, Cancel);
        var link = awake.Headers.Location;

        app.Connection.Error = WakingUp;
        var asleepAgain = await page.GetAsync(link, Cancel);

        app.Connection.Error = AllowanceUsedUp;
        var usedUp = await page.PutAsJsonAsync(address, build, Cancel);

        foreach (var answer in new[] { asleep, asleepAgain })
        {
            answer.StatusCode.ShouldBe(HttpStatusCode.ServiceUnavailable);
            (answer.Headers.RetryAfter?.Delta).ShouldBe(TimeSpan.FromSeconds(10));
            (await TitleAsync(answer)).ShouldBe("The database is waking up.");
        }

        awake.StatusCode.ShouldBe(HttpStatusCode.Created);
        usedUp.StatusCode.ShouldBe(HttpStatusCode.ServiceUnavailable);
        usedUp.Headers.RetryAfter.ShouldBeNull();
    }

    [Theory]
    [InlineData("Development")]
    [InlineData("Production")]
    public async Task Any_other_error_says_nothing_about_the_server(string environment)
    {
        await using var broken = new ShowroomApp { Environment = environment, WorkerSecret = "right" }; // no database at this address
        using var request = new HttpRequestMessage(HttpMethod.Get, "/api/v1/showroom");
        request.Headers.Add("X-Worker-Secret", "right");

        var answer = await broken.CreateClient().SendAsync(request, Cancel);

        answer.StatusCode.ShouldBe(HttpStatusCode.InternalServerError);
        answer.Headers.RetryAfter.ShouldBeNull();
        var body = await answer.Content.ReadAsStringAsync(Cancel);
        body.ShouldContain("An error occurred while processing your request.");
        body.ShouldNotContain("SQL");
        body.ShouldNotContain("127.0.0.1");
    }

    public async ValueTask InitializeAsync()
    {
        await using var db = database.Open();
        await SeedLoader.LoadAsync(db, TestCatalogue.Current);
    }

    public ValueTask DisposeAsync() => app.DisposeAsync();

    private static async Task<string?> TitleAsync(HttpResponseMessage answer)
    {
        (answer.Content.Headers.ContentType?.MediaType).ShouldBe("application/problem+json");
        return (await answer.Content.ReadFromJsonAsync<JsonNode>(Cancel))!["title"]!.GetValue<string>();
    }
}
