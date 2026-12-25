using Showroom.Api.Data;

namespace Showroom.Api.Catalogue;

public sealed record ShowroomDto(IReadOnlyList<BayDto> Bays);

public sealed record BayDto(string Anchor, int Sequence, CarCardDto Car);

/// <summary>What a list and the info card show of a car.</summary>
public sealed record CarCardDto(
    string Slug,
    string Make,
    string Model,
    string? Variant,
    int Year,
    string WallText,
    string Blurb,
    decimal BasePrice,
    string AssetFolder,
    IReadOnlyList<SpecDto> Headline);

public sealed record CarDto(
    CarCardDto Card,
    IReadOnlyList<SpecDto> Specs,
    IReadOnlyList<CarViewDto> Views,
    IReadOnlyList<OptionGroupDto> OptionGroups);

/// <summary>Holds a number or a text, never both.</summary>
public sealed record SpecDto(string Key, string Label, decimal? Number, string? Text, string? Unit, string SourceUrl);

public sealed record CarViewDto(
    string Code,
    string Label,
    string? ShortLabel,
    decimal AzimuthDeg,
    decimal ElevationDeg,
    decimal DistanceM,
    decimal TargetHeightM,
    decimal FovDeg,
    decimal AlongM);

public sealed record OptionGroupDto(
    string Code,
    string Label,
    string? ShortLabel,
    OptionControl Control,
    OptionPart Part,
    IReadOnlyList<string> ShownIn,
    string? HiddenHint,
    IReadOnlyList<OptionDto> Options);

public sealed record OptionDto(
    string Code,
    string Label,
    string? SwatchHex,
    decimal Price,
    bool IsDefault,
    IReadOnlyList<OptionEffectDto> Effects);

/// <summary>The same shape as <c>OptionEffect</c> in <c>contract.ts</c>.</summary>
public sealed record OptionEffectDto(
    TargetKind TargetKind,
    string TargetName,
    EffectAction Action,
    string? Property,
    string? Color,
    decimal? Number,
    string? AssetPath);
