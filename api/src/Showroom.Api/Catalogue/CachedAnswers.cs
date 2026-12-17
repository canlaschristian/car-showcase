using System.Security.Cryptography;
using System.Text.Json;
using Microsoft.AspNetCore.Http.Json;
using Microsoft.Extensions.Options;
using Microsoft.Net.Http.Headers;

namespace Showroom.Api.Catalogue;

/// <summary>
/// For answers that change only with the catalogue. The API keeps them for ten minutes. The browser keeps them too,
/// but asks every time whether they are still the same, and then gets only a 304.
/// </summary>
public static class CachedAnswers
{
    private const string Policy = "catalogue";

    public static void AddCachedAnswers(this IServiceCollection services) => services.AddOutputCache(cache =>
        cache.AddPolicy(Policy, policy => policy
            .Expire(TimeSpan.FromMinutes(10))
            .SetVaryByQuery([]))); // or a made-up query string would get past the cache and keep the database awake

    /// <summary>The endpoint returns a plain object, or null for a 404.</summary>
    public static RouteHandlerBuilder Cached(this RouteHandlerBuilder endpoint) => endpoint
        .CacheOutput(Policy)
        .AddEndpointFilter(AddTagAsync)
        .Produces(StatusCodes.Status304NotModified)
        .ProducesProblem(StatusCodes.Status503ServiceUnavailable);

    /// <summary>
    /// The cache compares tags only once it holds an answer. Right after a start it is empty, and then this comparison counts.
    /// The tag comes from the content, so it outlives a restart.
    /// </summary>
    private static async ValueTask<object?> AddTagAsync(EndpointFilterInvocationContext context, EndpointFilterDelegate next)
    {
        if (await next(context) is not { } answer)
        {
            return TypedResults.NotFound();
        }

        var json = context.HttpContext.RequestServices.GetRequiredService<IOptions<JsonOptions>>().Value.SerializerOptions;
        var body = JsonSerializer.SerializeToUtf8Bytes(answer, answer.GetType(), json);
        var tag = new EntityTagHeaderValue($"\"{Convert.ToHexStringLower(SHA256.HashData(body))[..16]}\"");

        context.HttpContext.Response.Headers.CacheControl = "no-cache"; // "keep it, but ask before you use it"
        return TypedResults.Bytes(body, "application/json; charset=utf-8", entityTag: tag);
    }
}
