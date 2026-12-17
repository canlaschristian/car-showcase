using Microsoft.Data.SqlClient;
using Microsoft.EntityFrameworkCore;

namespace Showroom.Api.Data;

public static class DatabaseSetup
{
    public static void AddShowroomDb(this IServiceCollection services) =>
        services.AddDbContext<ShowroomDb>((provider, options) => options.UseSqlServer(
            OneLongAttempt(provider.GetRequiredService<IConfiguration>().GetConnectionString("Showroom"))));

    /// <summary>
    /// Makes a sleeping database fail with the error that says so, and only once. SqlClient would silently try again.
    /// And Azure holds the sign-in for about 16 seconds before it answers, so the standard limit of 15 would turn
    /// that answer into a timeout.
    /// </summary>
    public static string OneLongAttempt(string? connectionString)
    {
        var connection = new SqlConnectionStringBuilder(connectionString) { ConnectRetryCount = 0 };

        if (!connection.ShouldSerialize("Connect Timeout")) // nobody has set a limit on purpose
        {
            connection.ConnectTimeout = 30;
        }

        return connection.ConnectionString;
    }
}
