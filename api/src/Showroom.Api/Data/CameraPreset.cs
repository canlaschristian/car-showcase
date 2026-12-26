namespace Showroom.Api.Data;

/// <summary>One of the six views of a car, as numbers. Nobody has to open Blender to change it.</summary>
public sealed class CameraPreset
{
    public int CarId { get; init; }

    /// <summary><c>three-quarter</c>, <c>front</c>, <c>side</c>, <c>rear</c>, <c>top</c> or <c>detail</c>.</summary>
    public required string Code { get; init; }

    public required string Label { get; set; }

    /// <summary>The name where a screen is small, for example <c>¾</c>. Empty when the label is short enough.</summary>
    public string? ShortLabel { get; set; }

    /// <summary>The angle around the car. 0 looks straight at the light wall, positive turns towards the car's nose.</summary>
    public required decimal AzimuthDeg { get; set; }

    /// <summary>The angle up from the floor.</summary>
    public required decimal ElevationDeg { get; set; }

    public required decimal DistanceM { get; set; }

    /// <summary>The height that the camera looks at.</summary>
    public required decimal TargetHeightM { get; set; }

    /// <summary>The lens: a larger angle shows more.</summary>
    public required decimal FovDeg { get; set; }

    /// <summary>
    /// For a view of the wheels: how far the front axle lies from the middle of the car, towards its nose. Where the
    /// free picture is too narrow for both wheels, the camera looks at the front one. 0 in every other view.
    /// </summary>
    public decimal AlongM { get; set; }

    public required byte SortOrder { get; set; }
}
