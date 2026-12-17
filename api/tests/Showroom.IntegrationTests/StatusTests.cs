using System.Data.Common;
using System.Diagnostics;
using System.Net;
using System.Net.Http.Json;
using System.Text.Json.Nodes;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.AspNetCore.TestHost;
using Microsoft.EntityFrameworkCore.Diagnostics;
using Microsoft.Extensions.DependencyInjection;
using Showroom.Api.Data;
using Showroom.Tests;

namespace Showroom.IntegrationTests;

public class StatusTests(SqlServer server, TestDatabase database) : IClassFixture<TestDatabase>
{
    [Fact]
    public async Task With_a_database_everything_is_ok()
    {
        await using var app = new ShowroomApp { ConnectionString = database.ConnectionString };

        var status = await GetStatusAsync(app);

        status["api"]!.GetValue<string>().ShouldBe("ok");
        status["database"]!.GetValue<string>().ShouldBe("ok");
    }

    [Fact]
    public async Task It_names_the_commit_that_is_running()
    {
        await using var app = new ShowroomApp();

        var status = await GetStatusAsync(app);

        status["commit"]!.GetValue<string>().ShouldMatch("^[0-9a-f]{7}$");
    }

    [Fact]
    public async Task Every_answer_names_the_commit_so_that_a_deploy_need_not_wake_the_database()
    {
        await using var app = new ShowroomApp();
        var status = await GetStatusAsync(app);

        var other = await app.CreateClient().GetAsync("/api/openapi/v1.json", TestContext.Current.CancellationToken);

        (other.Headers.TryGetValues("X-Api-Commit", out var commit) ? commit : []).ShouldBe([status["commit"]!.GetValue<string>()]);
    }

    [Fact]
    public async Task A_sleeping_database_is_waking()
    {
        await using var app = new ShowroomApp();
        await using var asleep = app.WithWebHostBuilder(host => host.ConfigureTestServices(services =>
            services.ConfigureDbContext<ShowroomDb>(options => options.AddInterceptors(new SleepingDatabase()))));

        var status = await GetStatusAsync(asleep);

        status["api"]!.GetValue<string>().ShouldBe("ok");
        status["database"]!.GetValue<string>().ShouldBe("waking");
    }

    [Fact]
    public async Task Without_a_database_it_still_answers_within_seconds()
    {
        await using var app = new ShowroomApp { ConnectionString = ShowroomApp.NoDatabase };
        var watch = Stopwatch.StartNew();

        var status = await GetStatusAsync(app);

        status["api"]!.GetValue<string>().ShouldBe("ok");
        status["database"]!.GetValue<string>().ShouldBe("unreachable");
        watch.Elapsed.ShouldBeLessThan(TimeSpan.FromSeconds(15));
    }

    [Fact]
    public async Task A_database_without_our_tables_is_not_ok()
    {
        await using var app = new ShowroomApp { ConnectionString = server.ConnectionStringFor("tempdb") };

        var status = await GetStatusAsync(app);

        status["database"]!.GetValue<string>().ShouldBe("unreachable");
    }

    [Fact]
    public async Task The_answer_is_never_stored_on_the_way()
    {
        await using var app = new ShowroomApp();

        var response = await app.CreateClient().GetAsync("/api/v1/status", TestContext.Current.CancellationToken);

        (response.Headers.CacheControl?.NoStore).ShouldBe(true);
    }

    private static async Task<JsonNode> GetStatusAsync(WebApplicationFactory<Program> app)
    {
        var response = await app.CreateClient().GetAsync("/api/v1/status", TestContext.Current.CancellationToken);

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        return (await response.Content.ReadFromJsonAsync<JsonNode>(TestContext.Current.CancellationToken))!;
    }

    private sealed class SleepingDatabase : DbConnectionInterceptor
    {
        public override ValueTask<InterceptionResult> ConnectionOpeningAsync(
            DbConnection connection, ConnectionEventData eventData, InterceptionResult result, CancellationToken cancellationToken = default) =>
            throw SqlExceptions.WithNumber(40613);
    }
}
