using System.Net;
using System.Net.Sockets;
using Microsoft.Data.SqlClient;
using Showroom.Api.Data;

namespace Showroom.UnitTests;

/// <summary>Real connections to a server that misbehaves, because the error numbers differ between Windows and Linux.</summary>
public sealed class BrokenConnectionTests : IDisposable
{
    private readonly TcpListener server = new(IPAddress.Loopback, port: 0);

    [Theory]
    [InlineData("closed")]
    [InlineData("reset")]
    public async Task A_connection_that_breaks_is_worth_another_try(string how)
    {
        server.Start();
        _ = BreakEveryConnectionAsync(reset: how == "reset");

        // The moment of the break decides which number the error gets, so one connection proves little.
        for (var attempt = 1; attempt <= 50; attempt++)
        {
            var error = await ConnectAsync();

            SqlErrors.PassesByItself(error).ShouldBeTrue(SqlErrors.Describe(error));
        }
    }

    [Fact]
    public async Task A_server_that_does_not_answer_in_time_is_worth_another_try()
    {
        // The operating system accepts the connection, but nobody ever reads from it.
        server.Start();

        var error = await ConnectAsync();

        SqlErrors.PassesByItself(error).ShouldBeTrue(SqlErrors.Describe(error));
    }

    public void Dispose() => server.Dispose();

    private async Task<SqlException> ConnectAsync()
    {
        var port = ((IPEndPoint)server.LocalEndpoint).Port;
        await using var connection = new SqlConnection(
            $"Server=tcp:127.0.0.1,{port};User ID=nobody;Password=none;Connect Timeout=2;ConnectRetryCount=0;Pooling=false");

        return await Should.ThrowAsync<SqlException>(() => connection.OpenAsync(TestContext.Current.CancellationToken));
    }

    private async Task BreakEveryConnectionAsync(bool reset)
    {
        while (server.Server.IsBound)
        {
            using var connection = await server.AcceptSocketAsync();
            connection.LingerState = new LingerOption(enable: reset, seconds: 0);
        }
    }
}
