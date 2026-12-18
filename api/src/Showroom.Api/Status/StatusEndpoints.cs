using System.Reflection;
using Microsoft.EntityFrameworkCore;
using Showroom.Api.Data;

namespace Showroom.Api.Status;

public sealed record StatusDto(string Api, DatabaseState Database, string Commit);

public enum DatabaseState
{
    Ok,
    Waking,
    Unreachable,
}

public static class StatusEndpoints
{
    /// <summary>For Azure, which asks whether the API runs. It never touches the database, so that the database can sleep.</summary>
    public const string HealthAddress = "/health/live";

    private static readonly string Commit = LiveCommit.From(
        typeof(StatusEndpoints).Assembly.GetCustomAttribute<AssemblyInformationalVersionAttribute>()?.InformationalVersion);

    /// <summary>Every answer names the commit, so that a deploy can check which version is live and let the database sleep.</summary>
    public static void UseCommitHeader(this WebApplication app) => app.Use((context, next) =>
    {
        context.Response.Headers["X-Api-Commit"] = Commit;
        return next(context);
    });

    public static void MapStatusEndpoints(this IEndpointRouteBuilder routes)
    {
        routes.MapGet(HealthAddress, () => Results.Ok()).ExcludeFromDescription();

        routes.MapGet("/api/v1/status", async (
            ShowroomDb db, ILogger<ShowroomDb> logger, HttpResponse response, CancellationToken cancellationToken) =>
        {
            response.Headers.CacheControl = "no-store";
            return new StatusDto("ok", await CheckAsync(db, logger, cancellationToken), Commit);
        })
        .WithName("getStatus")
        .WithTags("Status")
        .WithSummary("Whether API and database answer, and which version runs. Every call wakes the database");
    }

    /// <summary>Reads a table, because an open connection alone would hide a missing migration or missing rights.</summary>
    private static async Task<DatabaseState> CheckAsync(ShowroomDb db, ILogger logger, CancellationToken cancellationToken)
    {
        try
        {
            await db.Bays.AnyAsync(cancellationToken);
            return DatabaseState.Ok;
        }
        catch (Exception exception) when (SqlErrors.IsWakingUp(exception))
        {
            return DatabaseState.Waking;
        }
        catch (Exception exception) when (!cancellationToken.IsCancellationRequested)
        {
            logger.LogError("The database does not answer. {Reason}", SqlErrors.Describe(exception));
            return DatabaseState.Unreachable;
        }
    }
}
