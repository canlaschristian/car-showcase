namespace Showroom.Api.Data;

/// <summary>Who made something that this site shows, and what their licence asks us to say.</summary>
public sealed class AssetCredit
{
    public int Id { get; init; }

    /// <summary>Empty for what belongs to no car, for example a font.</summary>
    public int? CarId { get; set; }

    public Car? Car { get; set; }

    public required string Title { get; set; }

    public required string AuthorName { get; set; }

    public required string SourceUrl { get; set; }

    public required string LicenceCode { get; set; }

    public required string LicenceUrl { get; set; }

    public required string ChangesMade { get; set; }

    public required DateOnly RetrievedOn { get; set; }
}
