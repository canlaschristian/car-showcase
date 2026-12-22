namespace Showroom.Api.Data;

/// <summary>A car as a visitor saved it, with the prices of that day. Nothing changes it afterwards.</summary>
public sealed class Build
{
    /// <summary>The browser makes it, so a build that is sent twice is stored once.</summary>
    public required Guid Id { get; init; }

    /// <summary>The end of its short link, for example <c>7kq2m9xt</c>.</summary>
    public required string ShareCode { get; init; }

    public required int CarId { get; init; }

    public Car? Car { get; init; }

    /// <summary>The view it opens with, which is one of its car's.</summary>
    public required string CameraCode { get; init; }

    public required decimal TotalPrice { get; init; }

    /// <summary>By the clock of the database.</summary>
    public DateTime CreatedAtUtc { get; init; }

    public List<BuildOption> Options { get; init; } = [];
}
