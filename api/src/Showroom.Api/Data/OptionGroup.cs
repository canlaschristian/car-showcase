namespace Showroom.Api.Data;

/// <summary>Options of which a car always has exactly one, for example the paints.</summary>
public sealed class OptionGroup
{
    public int Id { get; init; }

    public required string Code { get; init; }

    public required string Label { get; set; }

    public required OptionControl Control { get; set; }

    public required byte SortOrder { get; set; }
}

/// <summary>How the panel shows the options of a group.</summary>
public enum OptionControl
{
    Swatch,
    Segmented,
    Toggle,
}
