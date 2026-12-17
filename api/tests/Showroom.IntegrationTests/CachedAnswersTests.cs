using System.Net;
using Showroom.Api.Data.Seed;
using static Showroom.IntegrationTests.TestCatalogue;

namespace Showroom.IntegrationTests;

/// <summary>The catalogue changes rarely, so the API and the browser both keep what they have.</summary>
public sealed class CachedAnswersTests(TestDatabase database) : IClassFixture<TestDatabase>, IAsyncLifetime
{
    private const string Bmw = "/api/v1/cars/bmw-m3-1986";

    private readonly ShowroomApp app = new() { ConnectionString = database.ConnectionString };

    public static TheoryData<string> Addresses => ["/api/v1/showroom", Bmw, "/api/v1/credits"];

    [Theory]
    [MemberData(nameof(Addresses))]
    public async Task A_second_call_lets_the_database_sleep(string address)
    {
        var first = await GetAsync(app, address);
        var opened = app.Connection.Opened;
        opened.ShouldBePositive();

        var second = await GetAsync(app, address);
        var withQuery = await GetAsync(app, address + "?made=up"); // nobody should get past the cache that easily

        app.Connection.Opened.ShouldBe(opened);
        (await BodyAsync(second)).ShouldBe(await BodyAsync(first));
        (await BodyAsync(withQuery)).ShouldBe(await BodyAsync(first));
    }

    [Theory]
    [MemberData(nameof(Addresses))]
    public async Task A_browser_that_has_the_answer_gets_only_304(string address)
    {
        var tag = TagOf(await GetAsync(app, address));

        var second = await GetAsync(app, address, tag);

        second.StatusCode.ShouldBe(HttpStatusCode.NotModified);
        (await BodyAsync(second)).ShouldBeEmpty();
        TagOf(second).ShouldBe(tag);
    }

    [Theory]
    [MemberData(nameof(Addresses))]
    public async Task The_tag_still_counts_after_a_restart_of_the_API(string address)
    {
        var tag = TagOf(await GetAsync(app, address));

        await using var restarted = new ShowroomApp { ConnectionString = database.ConnectionString };

        (await GetAsync(restarted, address, tag)).StatusCode.ShouldBe(HttpStatusCode.NotModified);
    }

    [Theory]
    [InlineData("W/{0}", HttpStatusCode.NotModified)] // Cloudflare marks a tag like this when it compresses the answer
    [InlineData("\"old\", {0}", HttpStatusCode.NotModified)]
    [InlineData("\"old\"", HttpStatusCode.OK)]
    public async Task Other_forms_of_the_tag_get_the_same_answer_from_a_full_and_from_an_empty_cache(string form, HttpStatusCode expected)
    {
        var tags = string.Format(form, TagOf(await GetAsync(app, Bmw)));
        await using var restarted = new ShowroomApp { ConnectionString = database.ConnectionString };

        (await GetAsync(app, Bmw, tags)).StatusCode.ShouldBe(expected);
        (await GetAsync(restarted, Bmw, tags)).StatusCode.ShouldBe(expected);
    }

    [Fact]
    public async Task A_new_price_gives_a_new_tag()
    {
        var tag = TagOf(await GetAsync(app, Bmw));
        await LoadAsync(Current with { Cars = [Porsche, TestCatalogue.Bmw with { BasePrice = 93000 }, Lancia] });
        await using var restarted = new ShowroomApp { ConnectionString = database.ConnectionString };

        var answer = await GetAsync(restarted, Bmw, tag);

        answer.StatusCode.ShouldBe(HttpStatusCode.OK);
        TagOf(answer).ShouldNotBe(tag);
    }

    [Theory]
    [MemberData(nameof(Addresses))]
    public async Task A_browser_keeps_the_answer_but_asks_every_time(string address)
    {
        var answer = await GetAsync(app, address);

        (answer.Headers.CacheControl?.ToString()).ShouldBe("no-cache");
    }

    public ValueTask InitializeAsync() => LoadAsync(Current);

    public ValueTask DisposeAsync() => app.DisposeAsync();

    private static string TagOf(HttpResponseMessage answer) => answer.Headers.ETag.ShouldNotBeNull().ToString();

    private static Task<string> BodyAsync(HttpResponseMessage answer) => answer.Content.ReadAsStringAsync(TestContext.Current.CancellationToken);

    private static async Task<HttpResponseMessage> GetAsync(ShowroomApp app, string address, string? tags = null)
    {
        using var request = new HttpRequestMessage(HttpMethod.Get, address);
        if (tags is not null)
        {
            request.Headers.TryAddWithoutValidation("If-None-Match", tags).ShouldBeTrue();
        }

        return await app.CreateClient().SendAsync(request, TestContext.Current.CancellationToken);
    }

    private async ValueTask LoadAsync(SeedFiles files)
    {
        await using var db = database.Open();
        await SeedLoader.LoadAsync(db, files);
    }
}
