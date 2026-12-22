using System.ComponentModel.DataAnnotations;

namespace Showroom.Api.Builds;

/// <summary>What a visitor wants to save. It holds no price, because the server works that out itself.</summary>
/// <param name="OptionCodes">One option of each group. A group that is left out gets the default of the car.</param>
public sealed record SaveBuildRequest(
    [Required, StringLength(60)] string CarSlug,
    [Required, MaxLength(20)] IReadOnlyList<string> OptionCodes,
    [Required, StringLength(20)] string ViewCode);

/// <summary>A saved build, with the prices of the day it was saved.</summary>
public sealed record BuildDto(
    string ShareCode,
    string CarSlug,
    string ViewCode,
    IReadOnlyList<BuildLineDto> Lines,
    decimal BasePrice,
    decimal TotalPrice,
    DateTime SavedAtUtc);

public sealed record BuildLineDto(string GroupCode, string OptionCode, string Label, decimal Price);
