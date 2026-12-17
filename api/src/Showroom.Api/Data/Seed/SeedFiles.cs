using System.Text.Json;
using System.Text.Json.Serialization;

namespace Showroom.Api.Data.Seed;

/// <summary>
/// The catalogue as the JSON files of this folder describe it. The place in a list becomes the order on the page,
/// so nobody has to number anything.
/// </summary>
public sealed record SeedFiles(
    IReadOnlyList<BaySeed> Bays,
    IReadOnlyList<OptionGroupSeed> OptionGroups,
    IReadOnlyList<CarSeed> Cars,
    IReadOnlyList<CreditSeed> Credits)
{
    /// <summary>Strict, because a misspelt field would otherwise be an empty column that nobody notices.</summary>
    private static readonly JsonSerializerOptions Json = new(JsonSerializerOptions.Strict)
    {
        PropertyNamingPolicy = JsonNamingPolicy.CamelCase,
        Converters = { new JsonStringEnumConverter(JsonNamingPolicy.KebabCaseLower, allowIntegerValues: false) },
    };

    public static SeedFiles Read(string folder) => new(
        ReadFile<IReadOnlyList<BaySeed>>(Path.Combine(folder, "bays.json")),
        ReadFile<IReadOnlyList<OptionGroupSeed>>(Path.Combine(folder, "option-groups.json")),
        [.. Directory.EnumerateFiles(Path.Combine(folder, "cars"), "*.json").Order(StringComparer.Ordinal).Select(ReadFile<CarSeed>)],
        ReadFile<IReadOnlyList<CreditSeed>>(Path.Combine(folder, "credits.json")));

    private static T ReadFile<T>(string path)
    {
        try
        {
            return JsonSerializer.Deserialize<T>(File.ReadAllText(path), Json)!;
        }
        catch (JsonException exception)
        {
            throw new InvalidDataException($"{Path.GetFileName(path)}: {exception.Message}", exception);
        }
    }
}

public sealed record BaySeed(string AnchorName, byte Sequence);

public sealed record OptionGroupSeed(string Code, string Label, OptionControl Control, IReadOnlyList<OptionSeed> Options);

public sealed record OptionSeed(string Code, string Label, IReadOnlyList<EffectSeed> Effects, string? SwatchHex = null);

public sealed record EffectSeed(
    TargetKind TargetKind,
    string TargetName,
    EffectAction Action,
    string? Property = null,
    string? Color = null,
    decimal? Number = null,
    string? AssetPath = null);

public sealed record CarSeed(
    string Slug,
    string Make,
    string Model,
    short Year,
    string WallText,
    string Blurb,
    decimal BasePrice,
    string AssetFolder,
    bool IsPublished,
    IReadOnlyList<SpecSeed> Specs,
    IReadOnlyList<ViewSeed> Views,
    IReadOnlyList<CarOptionSeed> Options,
    string? Variant = null,
    string? Bay = null);

public sealed record SpecSeed(
    string Key,
    string Label,
    string SourceUrl,
    decimal? Number = null,
    string? Text = null,
    string? Unit = null,
    bool IsHeadline = false);

public sealed record ViewSeed(
    string Code,
    string Label,
    decimal AzimuthDeg,
    decimal ElevationDeg,
    decimal DistanceM,
    decimal TargetHeightM,
    decimal FovDeg);

public sealed record CarOptionSeed(string Code, decimal Price, bool IsDefault = false);

public sealed record CreditSeed(
    string Title,
    string AuthorName,
    string SourceUrl,
    string LicenceCode,
    string LicenceUrl,
    string ChangesMade,
    DateOnly RetrievedOn,
    string? Car = null);
