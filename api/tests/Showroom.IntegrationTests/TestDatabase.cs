using Microsoft.EntityFrameworkCore;
using Showroom.Api.Data;

namespace Showroom.IntegrationTests;

/// <summary>A database of its own for one test class. It has all migrations and is dropped at the end.</summary>
public sealed class TestDatabase(SqlServer server) : IAsyncLifetime
{
    public string ConnectionString { get; } = server.ConnectionStringFor(NewName());

    public static string NewName() => $"Longhall_Test_{Guid.NewGuid():N}";

    public ShowroomDb Open() => Open(ConnectionString);

    public static ShowroomDb Open(string connectionString) =>
        new(new DbContextOptionsBuilder<ShowroomDb>().UseSqlServer(connectionString).Options);

    public async ValueTask InitializeAsync()
    {
        await using var db = Open();
        await db.Database.MigrateAsync();
    }

    public async ValueTask DisposeAsync()
    {
        await using var db = Open();
        await db.Database.EnsureDeletedAsync();
    }
}
