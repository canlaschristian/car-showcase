using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;

namespace Showroom.IntegrationTests;

/// <summary>The real application in memory, with the settings that a test asks for.</summary>
public sealed class ShowroomApp : WebApplicationFactory<Program>
{
    /// <summary>Nothing listens on port 1.</summary>
    public const string NoDatabase = "Server=tcp:127.0.0.1,1;Database=Longhall;Integrated Security=true;Connect Timeout=5";

    public string Environment { get; init; } = "Development";

    public string ConnectionString { get; init; } = NoDatabase;

    public string? WorkerSecret { get; init; }

    protected override void ConfigureWebHost(IWebHostBuilder builder)
    {
        builder.UseEnvironment(Environment);
        builder.UseSetting("ConnectionStrings:Showroom", ConnectionString);
        builder.UseSetting("Worker:Secret", WorkerSecret);
    }
}
