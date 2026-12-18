namespace Showroom.Api.Data;

/// <summary>One change that an option makes to the car or to its surroundings (section 2.6 of the plan).</summary>
public sealed class OptionEffect
{
    public int Id { get; init; }

    public int OptionId { get; init; }

    public required TargetKind TargetKind { get; init; }

    /// <summary>A name in the model file, for example <c>Body_Paint</c>, or one of the three things that the engine makes.</summary>
    public required string TargetName { get; init; }

    public required EffectAction Action { get; init; }

    /// <summary>Only for a number: which setting of the material it is, for example <c>roughness</c>.</summary>
    public string? Property { get; init; }

    public string? ColorHex { get; set; }

    public decimal? NumberValue { get; set; }

    public string? AssetPath { get; set; }

    public byte SortOrder { get; set; }
}

/// <summary>The same words as <c>TargetKind</c> in <c>contract.ts</c>.</summary>
public enum TargetKind
{
    Material,
    Node,
    Light,
    Wall,
    Slot,
}

/// <summary>The same words as <c>EffectAction</c> in <c>contract.ts</c>.</summary>
public enum EffectAction
{
    Color,
    Texture,
    Visibility,
    Intensity,
    ModelSwap,
    Number,
}
