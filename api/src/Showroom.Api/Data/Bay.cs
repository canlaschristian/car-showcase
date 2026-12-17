namespace Showroom.Api.Data;

/// <summary>A place in the hall where one car stands.</summary>
public sealed class Bay
{
    public int Id { get; init; }

    /// <summary>The name of the object in <c>hall.glb</c> that marks the place, for example <c>Bay_01</c>.</summary>
    public required string AnchorName { get; set; }

    /// <summary>The order of the Previous and Next buttons.</summary>
    public required byte Sequence { get; set; }
}
