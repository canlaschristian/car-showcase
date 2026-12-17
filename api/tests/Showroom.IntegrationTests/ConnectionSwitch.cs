using System.Data.Common;
using Microsoft.EntityFrameworkCore.Diagnostics;
using Showroom.Tests;

namespace Showroom.IntegrationTests;

/// <summary>Stands between the application and SQL Server: counts the connections, and fails like Azure does.</summary>
public sealed class ConnectionSwitch : DbConnectionInterceptor
{
    public int Opened { get; private set; }

    /// <summary>The SQL error of every new connection, for example 40613 from a sleeping database. Null lets them through.</summary>
    public int? Error { get; set; }

    public override ValueTask<InterceptionResult> ConnectionOpeningAsync(
        DbConnection connection, ConnectionEventData eventData, InterceptionResult result, CancellationToken cancellationToken = default)
    {
        Opened++;
        return Error is { } number ? throw SqlExceptions.WithNumber(number) : ValueTask.FromResult(result);
    }
}
