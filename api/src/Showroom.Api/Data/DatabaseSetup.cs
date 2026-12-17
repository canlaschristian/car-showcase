using Microsoft.Data.SqlClient;
using Microsoft.EntityFrameworkCore;

namespace Showroom.Api.Data;

public static class DatabaseSetup
{
    public static void AddShowroomDb(this IServiceCollection services) =>
        services.AddDbContext<ShowroomDb>((provider, options) => options.UseSqlServer(
            FailAtOnce(provider.GetRequiredService<IConfiguration>().GetConnectionString("Showroom"))));

    /// <summary>
    /// Switches off the silent second attempts of SqlClient. A sleeping database must fail at once,
    /// so that the visitor can be told about it.
    /// </summary>
    public static string FailAtOnce(string? connectionString) =>
        new SqlConnectionStringBuilder(connectionString) { ConnectRetryCount = 0 }.ConnectionString;
}
