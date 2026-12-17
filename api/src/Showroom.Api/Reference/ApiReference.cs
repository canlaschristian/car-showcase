using Scalar.AspNetCore;

namespace Showroom.Api.Reference;

/// <summary>
/// The OpenAPI document of this API, and a page to read it. Both are public, and both live under /api/,
/// because that is what the Worker forwards.
/// </summary>
public static class ApiReference
{
    private const string DocumentAddress = "/api/openapi/{documentName}.json";

    public static void AddApiReference(this IServiceCollection services) => services.AddOpenApi(openApi => openApi.AddDocumentTransformer((document, _, _) =>
    {
        document.Info.Title = "Longhall API";

        // By default this names the API's internal address, and generated clients would call that one.
        document.Servers = null;
        return Task.CompletedTask;
    }));

    public static void MapApiReference(this IEndpointRouteBuilder routes)
    {
        routes.MapOpenApi(DocumentAddress);
        routes.MapScalarApiReference("/api/docs", page => page
            .WithTitle("Longhall API")
            .WithOpenApiRoutePattern(DocumentAddress)

            // Nothing on this page shall talk to Scalar's servers or lead a visitor there.
            .DisableTelemetry()
            .DisableAgent()
            .HideDeveloperTools()
            .HideClientButton());
    }
}
