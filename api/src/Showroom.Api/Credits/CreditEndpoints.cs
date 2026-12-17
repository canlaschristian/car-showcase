using Microsoft.EntityFrameworkCore;
using Showroom.Api.Catalogue;
using Showroom.Api.Data;

namespace Showroom.Api.Credits;

/// <param name="CarSlug">Null for what belongs to no car, for example a font.</param>
public sealed record CreditDto(
    string? CarSlug,
    string Title,
    string Author,
    string SourceUrl,
    string Licence,
    string LicenceUrl,
    string ChangesMade);

public static class CreditEndpoints
{
    public static void MapCreditEndpoints(this IEndpointRouteBuilder routes) => routes.MapGet("/api/v1/credits", GetCreditsAsync)
        .Cached()
        .WithName("getCredits")
        .WithTags("Catalogue")
        .WithSummary("Who made the models and fonts, and under which licence");

    /// <summary>The cars in the order of their bays, then everything else.</summary>
    private static async Task<List<CreditDto>> GetCreditsAsync(ShowroomDb db, CancellationToken cancellationToken) => await db.AssetCredits
        .Where(credit => credit.Car == null || credit.Car.IsPublished)
        .OrderBy(credit => credit.Car == null)
        .ThenBy(credit => credit.Car!.Bay!.Sequence)
        .ThenBy(credit => credit.Title)
        .Select(credit => new CreditDto(
            credit.Car!.Slug, credit.Title, credit.AuthorName, credit.SourceUrl, credit.LicenceCode, credit.LicenceUrl, credit.ChangesMade))
        .ToListAsync(cancellationToken);
}
