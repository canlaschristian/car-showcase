namespace Showroom.Api.Data;

/// <summary>Options of which a car always has exactly one, for example the paints.</summary>
public sealed class OptionGroup
{
    public int Id { get; init; }

    public required string Code { get; init; }

    public required string Label { get; set; }

    /// <summary>
    /// The name where there is little room, and in the words for a choice: <c>Calipers</c> gives "Red calipers". Empty
    /// when the label serves for both.
    /// </summary>
    public string? ShortLabel { get; set; }

    public required OptionControl Control { get; set; }

    public required OptionPart Part { get; set; }

    /// <summary>
    /// The codes of the views in which one sees what the group changes, first the one that the page offers from any
    /// other view. The column holds the list as JSON, for example <c>["rear"]</c>.
    /// </summary>
    public required IReadOnlyList<string> ShownIn { get; set; }

    /// <summary>Where it is when a view hides it, for example <c>behind the rims</c>. Empty when every view shows it.</summary>
    public string? HiddenHint { get; set; }

    public required byte SortOrder { get; set; }
}

/// <summary>How the panel shows the options of a group.</summary>
public enum OptionControl
{
    Swatch,
    Segmented,
    Toggle,
}

/// <summary>The part of the panel in which a group stands.</summary>
public enum OptionPart
{
    Paint,
    Wheels,
    Light,
}
