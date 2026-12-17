using Microsoft.Data.SqlClient;
using Showroom.IntegrationTests;
using Testcontainers.MsSql;

[assembly: AssemblyFixture(typeof(SqlServer))]

namespace Showroom.IntegrationTests;

/// <summary>The SQL Server behind all tests: the installed one on your machine, a container in CI.</summary>
public sealed class SqlServer : IAsyncLifetime
{
    private MsSqlContainer? container;
    private string connectionString = "Server=localhost;Integrated Security=true;TrustServerCertificate=true";

    public async ValueTask InitializeAsync()
    {
        if (Environment.GetEnvironmentVariable("CI") != "true")
        {
            return;
        }

        container = new MsSqlBuilder("mcr.microsoft.com/mssql/server:2022-CU27-ubuntu-22.04").Build();
        await container.StartAsync();
        connectionString = container.GetConnectionString();
    }

    public string ConnectionStringFor(string database) =>
        new SqlConnectionStringBuilder(connectionString) { InitialCatalog = database }.ConnectionString;

    public async ValueTask DisposeAsync()
    {
        if (container is not null)
        {
            await container.DisposeAsync();
        }
    }
}
