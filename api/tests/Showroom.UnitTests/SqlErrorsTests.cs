using Showroom.Api.Data;
using Showroom.Tests;

namespace Showroom.UnitTests;

public class SqlErrorsTests
{
    [Fact]
    public void A_sleeping_database_is_waking_up()
    {
        SqlErrors.IsWakingUp(SqlExceptions.WithNumber(40613)).ShouldBeTrue();
    }

    [Fact]
    public void A_sleeping_database_is_recognised_inside_the_error_that_EF_Core_puts_around_it()
    {
        var wrapped = new InvalidOperationException("Likely due to a transient failure.", SqlExceptions.WithNumber(40613));

        SqlErrors.IsWakingUp(wrapped).ShouldBeTrue();
    }

    [Theory]
    [InlineData(208)] // no such table
    [InlineData(4060)] // no such database
    [InlineData(18456)] // login failed
    [InlineData(40615)] // blocked by the firewall
    public void Any_other_SQL_error_is_not_waking_up(int number)
    {
        SqlErrors.IsWakingUp(SqlExceptions.WithNumber(number)).ShouldBeFalse();
    }

    [Fact]
    public void An_error_without_SQL_Server_in_it_is_not_waking_up()
    {
        SqlErrors.IsWakingUp(new TimeoutException()).ShouldBeFalse();
    }

    [Fact]
    public void The_log_gets_one_line_with_the_number_of_the_SQL_error()
    {
        var wrapped = new InvalidOperationException("Likely due to a transient failure.", SqlExceptions.WithNumber(18456, "Login failed.\r\nSecond line."));

        SqlErrors.Describe(wrapped).ShouldBe("SQL error 18456: Login failed. Second line.");
    }

    [Fact]
    public void The_log_gets_the_message_of_any_other_error()
    {
        SqlErrors.Describe(new TimeoutException("Nobody answered.")).ShouldBe("Nobody answered.");
    }
}
