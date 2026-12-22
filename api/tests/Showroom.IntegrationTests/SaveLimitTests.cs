using System.Collections.Concurrent;
using System.Net;
using System.Net.Http.Json;
using System.Text.Json.Nodes;
using Microsoft.AspNetCore.TestHost;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;
using Showroom.Api.Data.Seed;

namespace Showroom.IntegrationTests;

/// <summary>Ten saves a minute for each visitor, whose address the Worker passes on.</summary>
public sealed class SaveLimitTests(TestDatabase database) : IClassFixture<TestDatabase>, IAsyncLifetime
{
    private const string Somebody = "203.0.113.7";

    private readonly ShowroomApp app = new() { ConnectionString = database.ConnectionString };

    private static CancellationToken Cancel => TestContext.Current.CancellationToken;

    [Fact]
    public async Task The_eleventh_save_within_a_minute_gets_a_clear_message()
    {
        var first = await SaveAsync(Somebody, 10);

        var eleventh = await SaveAsync(Somebody);

        first.ShouldAllBe(answer => answer.StatusCode == HttpStatusCode.Created);
        eleventh.StatusCode.ShouldBe(HttpStatusCode.TooManyRequests);
        (eleventh.Content.Headers.ContentType?.MediaType).ShouldBe("application/problem+json");
        (await eleventh.Content.ReadFromJsonAsync<JsonNode>(Cancel))!["title"]!.GetValue<string>().ShouldBe("Ten saves a minute is the limit.");
    }

    [Theory]
    [InlineData(Somebody, "203.0.113.8", true)]
    [InlineData("2001:db8:1:2::1", "2001:db8:1:3::1", true)]
    [InlineData("2001:db8:1:2::1", "2001:db8:1:2:aaaa:bbbb:cccc:dddd", false)] // one home has all of these, and could take a new one for each save
    [InlineData(Somebody, "::ffff:203.0.113.7", false)] // the same address in the other notation
    public async Task Each_visitor_has_ten_of_their_own(string one, string other, bool another)
    {
        await SaveAsync(one, 10);

        var answer = await SaveAsync(other);

        answer.StatusCode.ShouldBe(another ? HttpStatusCode.Created : HttpStatusCode.TooManyRequests);
    }

    [Fact]
    public async Task Without_an_address_everybody_shares_one_limit()
    {
        // The Worker always sends one. If it ever does not, the limit gets stricter, and does not go away.
        await SaveAsync(null, 10);

        (await SaveAsync(null)).StatusCode.ShouldBe(HttpStatusCode.TooManyRequests);
        (await SaveAsync("no address")).StatusCode.ShouldBe(HttpStatusCode.TooManyRequests);
    }

    [Fact]
    public async Task Whoever_has_reached_the_limit_can_still_open_builds_and_cars()
    {
        var saved = (await SaveAsync(Somebody, 11))[0].Headers.Location!.ToString();

        foreach (var address in new[] { saved, "/api/v1/cars/bmw-m3-1986" })
        {
            using var request = new HttpRequestMessage(HttpMethod.Get, address);
            request.Headers.Add("X-Visitor-Address", Somebody);
            (await app.CreateClient().SendAsync(request, Cancel)).StatusCode.ShouldBe(HttpStatusCode.OK);
        }
    }

    [Fact]
    public async Task The_address_of_a_visitor_is_neither_logged_nor_stored()
    {
        var log = new LogBook();
        await using var logging = app.WithWebHostBuilder(host => host.ConfigureTestServices(services => services
            .AddLogging(logs => logs.ClearProviders().AddProvider(log).SetMinimumLevel(LogLevel.Trace).AddFilter(null, LogLevel.Trace))));

        await SaveAsync(Somebody, 11, logging.CreateClient());

        log.Lines.ShouldNotBeEmpty();
        log.Lines.Where(line => line.Contains(Somebody)).ShouldBeEmpty();
        await using var db = database.Open();
        var columns = await db.Database.SqlQuery<string>($"SELECT name AS Value FROM sys.columns WHERE object_id IN (OBJECT_ID('Builds'), OBJECT_ID('BuildOptions'))").ToListAsync(Cancel);
        columns.ShouldBe(
            ["Id", "ShareCode", "CarId", "CameraCode", "TotalPrice", "CreatedAtUtc", "BuildId", "OptionGroupId", "OptionId", "CarId", "PriceAtSave"], ignoreOrder: true);
    }

    public async ValueTask InitializeAsync()
    {
        await using var db = database.Open();
        await SeedLoader.LoadAsync(db, TestCatalogue.Current);
    }

    public ValueTask DisposeAsync() => app.DisposeAsync();

    private async Task<List<HttpResponseMessage>> SaveAsync(string? visitor, int times, HttpClient? page = null)
    {
        var answers = new List<HttpResponseMessage>();
        for (var i = 0; i < times; i++)
        {
            answers.Add(await SaveAsync(visitor, page));
        }

        return answers;
    }

    private async Task<HttpResponseMessage> SaveAsync(string? visitor, HttpClient? page = null)
    {
        using var request = new HttpRequestMessage(HttpMethod.Put, $"/api/v1/builds/{Guid.NewGuid()}")
        {
            Content = JsonContent.Create(new { carSlug = "bmw-m3-1986", optionCodes = Array.Empty<string>(), viewCode = "side" }),
        };
        if (visitor is not null)
        {
            request.Headers.TryAddWithoutValidation("X-Visitor-Address", visitor).ShouldBeTrue();
        }

        return await (page ?? app.CreateClient()).SendAsync(request, Cancel);
    }

    /// <summary>Keeps every line that the application writes, with the values that belong to it.</summary>
    private sealed class LogBook : ILoggerProvider, ILogger
    {
        public ConcurrentQueue<string> Lines { get; } = [];

        public ILogger CreateLogger(string categoryName) => this;

        public IDisposable? BeginScope<TState>(TState state)
            where TState : notnull
        {
            Lines.Enqueue($"{state}");
            return null;
        }

        public bool IsEnabled(LogLevel logLevel) => true;

        public void Log<TState>(LogLevel logLevel, EventId eventId, TState state, Exception? exception, Func<TState, Exception?, string> formatter) =>
            Lines.Enqueue($"{formatter(state, exception)} {exception}");

        public void Dispose()
        {
        }
    }
}
