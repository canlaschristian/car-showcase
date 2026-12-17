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
        var used = new SqlConnectionStringBuilder(DatabaseSetup.FailAtOnce(configured));

        used.ConnectRetryCount.ShouldBe(0);
        used.DataSource.ShouldBe("somewhere");
        used.InitialCatalog.ShouldBe("Longhall");
    }

    [Fact]
    public void A_forgotten_setting_does_not_stop_the_program()
    {
        Should.NotThrow(() => DatabaseSetup.FailAtOnce(null));
    }
}
