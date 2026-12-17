using Microsoft.Data.SqlClient;
using Microsoft.Extensions.Logging.Abstractions;
using Showroom.Api.Data;
using Showroom.Tests;

namespace Showroom.UnitTests;

public class RetryTests
{
    private readonly FastClock clock = new();
    private int attempts;

    [Theory]
    [InlineData(40613)] // the database is waking up
    [InlineData(40615)] // the firewall does not know its new rule yet
    [InlineData(40197)] // Azure is moving the database
    [InlineData(40501)] // Azure is busy
    [InlineData(-2)] // no answer in time
    [InlineData(258)] // the server could not be reached in time
    [InlineData(0)] // the connection broke, seen from Linux
    [InlineData(10052)] // the same, and the moment decides which of these five numbers arrives
    [InlineData(10053)]
    [InlineData(10054)]
    [InlineData(10057)]
    [InlineData(10058)]
    public async Task Tries_again_until_it_works(int number)
    {
        await RunAsync(() => attempts < 3 ? throw SqlExceptions.WithNumber(number) : Task.CompletedTask);

        attempts.ShouldBe(3);
    }

    [Fact]
    public async Task Tries_again_when_EF_Core_has_put_its_own_error_around_the_SQL_error()
    {
        await RunAsync(() => attempts < 2
            ? throw new InvalidOperationException("Likely due to a transient failure.", SqlExceptions.WithNumber(40613))
            : Task.CompletedTask);

        attempts.ShouldBe(2);
    }

    [Fact]
    public async Task Gives_up_after_five_minutes_with_the_last_error()
    {
        var start = clock.GetTimestamp();

        var error = await Should.ThrowAsync<SqlException>(() => RunAsync(() => throw SqlExceptions.WithNumber(40615)));

        error.Number.ShouldBe(40615);
        clock.GetElapsedTime(start).ShouldBeInRange(TimeSpan.FromMinutes(5), TimeSpan.FromMinutes(5.5));
    }

    [Theory]
    [InlineData(18456)] // login failed
    [InlineData(4060)] // no such database
    [InlineData(2714)] // a migration wants to create a table that is already there
    public async Task An_error_that_waiting_cannot_cure_ends_it_at_once(int number)
    {
        await Should.ThrowAsync<SqlException>(() => RunAsync(() => throw SqlExceptions.WithNumber(number)));

        attempts.ShouldBe(1);
    }

    private Task RunAsync(Func<Task> work) => Retry.WhileUnavailableAsync(
        () =>
        {
            attempts++;
            return work();
        },
        clock,
        NullLogger.Instance);
}
