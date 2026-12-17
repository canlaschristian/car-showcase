namespace Showroom.Api.Data;

/// <summary>An option that a car offers, with the price it has there.</summary>
public sealed class CarOption
{
    public int CarId { get; init; }

    public int OptionId { get; init; }

    public Option? Option { get; init; }

    /// <summary>Repeats the group of the option, so that the database can see to one default per group.</summary>
    public int OptionGroupId { get; init; }

    public required decimal Price { get; set; }

    public bool IsDefault { get; set; }

    public required byte SortOrder { get; set; }
}
