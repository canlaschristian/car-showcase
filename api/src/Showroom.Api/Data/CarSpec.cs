namespace Showroom.Api.Data;

/// <summary>One line of the specifications. It holds a number or a text, never both.</summary>
public sealed class CarSpec
{
    public int CarId { get; init; }

    /// <summary>The same for every car, for example <c>power</c> or <c>top-speed</c>.</summary>
    public required string SpecKey { get; init; }

    public required string Label { get; set; }

    public decimal? NumberValue { get; set; }

    public string? TextValue { get; set; }

    public string? Unit { get; set; }

    public required byte SortOrder { get; set; }

    /// <summary>Shown on the info card next to the car.</summary>
    public bool IsHeadline { get; set; }

    /// <summary>The page that proves the figure.</summary>
    public required string SourceUrl { get; set; }
}
