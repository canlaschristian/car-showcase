namespace Showroom.Api.Data;

public sealed class Car
{
    public int Id { get; init; }

    /// <summary>The name in the address, for example <c>bmw-m3-1986</c>.</summary>
    public required string Slug { get; set; }

    public required string Make { get; set; }

    public required string Model { get; set; }

    public string? Variant { get; set; }

    public required short ModelYear { get; set; }

    /// <summary>The huge word on the light wall behind the car.</summary>
    public required string WallText { get; set; }

    public required string Blurb { get; set; }

    public required decimal BasePrice { get; set; }

    public int? BayId { get; set; }

    public Bay? Bay { get; set; }

    /// <summary>Where its model files lie under <c>/models/</c>. The version is part of it: <c>bmw-m3-1986/v1</c>.</summary>
    public required string AssetFolder { get; set; }

    public bool IsPublished { get; set; }

    public byte[] RowVersion { get; private set; } = [];

    public List<CarSpec> Specs { get; } = [];

    public List<CameraPreset> Views { get; } = [];

    public List<CarOption> Options { get; } = [];
}
