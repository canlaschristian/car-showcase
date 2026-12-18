using System.Security.Cryptography;
using System.Text.Json;
using Microsoft.AspNetCore.Http.Json;
using Microsoft.Extensions.Options;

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
    /// The tag comes from the content, so it outlives a restart. Only the cache compares it: it stores no 304,
    /// so an endpoint that sent one would have to ask the database again for the next visitor.
    /// </summary>
    private static async ValueTask<object?> AddTagAsync(EndpointFilterInvocationContext context, EndpointFilterDelegate next)
    {
        if (await next(context) is not { } answer)
        {
            return TypedResults.NotFound();
        }

        var json = context.HttpContext.RequestServices.GetRequiredService<IOptions<JsonOptions>>().Value.SerializerOptions;
        var body = JsonSerializer.SerializeToUtf8Bytes(answer, answer.GetType(), json);

        var headers = context.HttpContext.Response.Headers;
        headers.ETag = $"\"{Convert.ToHexStringLower(SHA256.HashData(body))[..16]}\"";
        headers.CacheControl = "no-cache"; // "keep it, but ask before you use it"
        return TypedResults.Bytes(body, "application/json; charset=utf-8");
    }
}
