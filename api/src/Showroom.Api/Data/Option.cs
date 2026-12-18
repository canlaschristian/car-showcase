namespace Showroom.Api.Data;

/// <summary>Something a visitor can choose. What it changes on the car is in its effects, not in the code.</summary>
public sealed class Option
{
    public int Id { get; init; }

    public int OptionGroupId { get; init; }

    public OptionGroup? Group { get; init; }

    /// <summary>Share links contain it, so it never changes and is never used again for something else.</summary>
    public required string Code { get; init; }

    public required string Label { get; set; }

    public string? SwatchHex { get; set; }

    public List<OptionEffect> Effects { get; } = [];
}
