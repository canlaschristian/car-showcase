using Microsoft.Data.SqlClient;
using Showroom.Api.Data;

namespace Showroom.UnitTests;

public class ConnectionStringTests
{
    [Theory]
    [InlineData("Server=somewhere;Database=Longhall")]
    [InlineData("Server=somewhere;Database=Longhall;Connect Retry Count=5")]
    public void SqlClient_never_tries_again_by_itself(string configured)
    {
        var used = new SqlConnectionStringBuilder(DatabaseSetup.OneLongAttempt(configured));

        used.ConnectRetryCount.ShouldBe(0);
        used.DataSource.ShouldBe("somewhere");
        used.InitialCatalog.ShouldBe("Longhall");
    }

    [Fact]
    public void A_forgotten_setting_does_not_stop_the_program()
    {
        Should.NotThrow(() => DatabaseSetup.OneLongAttempt(null));
    }

    [Fact]
    public void The_API_waits_until_Azure_says_that_the_database_sleeps()
    {
        var used = new SqlConnectionStringBuilder(DatabaseSetup.OneLongAttempt("Server=anywhere"));

        // Azure took 16 seconds to send error 40613, every time (measured on 17 December 2026).
        used.ConnectTimeout.ShouldBeGreaterThan(20);
    }

    [Fact]
    public void A_limit_that_was_set_on_purpose_stays()
    {
        var used = new SqlConnectionStringBuilder(DatabaseSetup.OneLongAttempt("Server=anywhere;Connect Timeout=5"));

        used.ConnectTimeout.ShouldBe(5);
    }
}
