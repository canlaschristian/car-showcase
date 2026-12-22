namespace Showroom.Api.Data;

/// <summary>The option of one group in a saved build, with the price it had on that day.</summary>
public sealed class BuildOption
{
    public Guid BuildId { get; init; }

    public required int OptionGroupId { get; init; }

    public required int OptionId { get; init; }

    /// <summary>Repeats the car of the build, so that the database can see to it that this car offers the option.</summary>
    public required int CarId { get; init; }

    /// <summary>The option as the car offers it today.</summary>
    public CarOption? Offer { get; init; }

    public required decimal PriceAtSave { get; init; }
}
