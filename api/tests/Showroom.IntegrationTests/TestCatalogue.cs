using Showroom.Api.Data;
using Showroom.Api.Data.Seed;

namespace Showroom.IntegrationTests;

/// <summary>A small catalogue for the tests, so that a change of the real one breaks none of them.</summary>
internal static class TestCatalogue
{
    public static readonly CarSeed Porsche = new(
        "porsche-911-turbo-1975", "Porsche", "911 Turbo 3.0", 1975, "911 TURBO", "Turbocharged.", 148000, "porsche-911-turbo-1975/v1", true,
        [ // neither these nor the views are in the order of the alphabet, so a missing sort shows
            new("power", "Power", "https://example.com/911", Number: 260, Unit: "PS", IsHeadline: true),
            new("engine", "Engine", "https://example.com/911", Text: "3.0 flat six, turbo"),
        ],
        [new("top", "Top", 0, 80, 4.6m, 0.4m, 55), new("side", "Side", 0, 4, 7, 1.1m, 42)],
        [new("paint-signal-red", 0, IsDefault: true), new("paint-lagoon-blue", 650), new("finish-gloss", 0, IsDefault: true), new("finish-matte", 2100)],
        Bay: "Bay_01");

    public static readonly CarSeed Bmw = new(
        "bmw-m3-1986", "BMW", "M3", 1986, "M3", "Built to race.", 92000, "bmw-m3-1986/v1", true,
        [new("power", "Power", "https://example.com/m3", Number: 200, Unit: "PS", IsHeadline: true)],
        [new("side", "Side", 0, 4, 7, 1.1m, 42, AlongM: 1.28m, ShortLabel: "S")],
        [new("paint-signal-red", 0), new("paint-lagoon-blue", 650, IsDefault: true), new("finish-gloss", 0, IsDefault: true)],
        Variant: "E30",
        Bay: "Bay_02");

    public static readonly CarSeed Lancia = new(
        "lancia-delta-integrale-1993", "Lancia", "Delta HF Integrale", 1993, "INTEGRALE", "Rally champion.", 88000, "lancia-delta-integrale-1993/v1", false,
        [],
        [new("side", "Side", 0, 4, 7, 1.1m, 42)],
        [new("paint-signal-red", 0, IsDefault: true), new("finish-gloss", 0, IsDefault: true)],
        Bay: "Bay_03");

    public static readonly SeedFiles Current = new(
        [new("Bay_01", 1), new("Bay_02", 2), new("Bay_03", 3)],
        [
            new("paint", "Paint", OptionControl.Swatch, OptionPart.Paint, ["side", "top"],
            [
                new("paint-signal-red", "Signal red", [Colour(TargetKind.Material, "Body_Paint", "#B5121B"), Colour(TargetKind.Wall, "Light_Wall", "#D8232D")], "#B5121B"),
                new("paint-lagoon-blue", "Lagoon blue", [Colour(TargetKind.Material, "Body_Paint", "#0B4F8A"), Colour(TargetKind.Wall, "Light_Wall", "#1E78D2")], "#0B4F8A"),
            ]),
            new("finish", "Finish", OptionControl.Segmented, OptionPart.Light, ["side"],
            [
                new("finish-gloss", "Gloss", [Number("roughness", 0.35m), Number("clearcoat", 1)]),
                new("finish-matte", "Matte", [Number("roughness", 0.62m), Number("clearcoat", 0)]),
            ], HiddenHint: "on the doors", ShortLabel: "Shine"),
        ],
        [Porsche, Bmw, Lancia],
        [Credit("911", "Porsche AG owns the design.", Porsche.Slug), Credit("M3 E30", "None", Bmw.Slug), Credit("Mona Sans", "None", null)]);

    /// <summary>Differs from the current set in every way that a file can change between two versions.</summary>
    public static readonly SeedFiles Older = new(
        [new("Bay_01", 1), new("Bay_02", 3), new("Bay_Gone", 2)],
        [
            new("finish", "Surface", OptionControl.Toggle, OptionPart.Wheels, ["top"], [new("finish-gloss", "Shiny", [Number("roughness", 0.1m), Number("metalness", 1)], "#FFFFFF")]),
            new("paint", "Paint", OptionControl.Swatch, OptionPart.Paint, ["top", "side"], // the same views in another order
            [
                new("paint-gone", "Gone", [Colour(TargetKind.Material, "Body_Paint", "#123456")], "#123456"),
                new("paint-lagoon-blue", "Lagoon blue", [Colour(TargetKind.Material, "Body_Paint", "#0B4F8A")]),
                new("paint-signal-red", "Red", [Colour(TargetKind.Material, "Body_Paint", "#FF0000"), Colour(TargetKind.Wall, "Light_Wall", "#D8232D")], "#FF0000"),
            ], HiddenHint: "all over the car", ShortLabel: "Coat"),
            new("group-gone", "Gone", OptionControl.Segmented, OptionPart.Light, ["gone"], [new("finish-matte", "Matte, in another group", [Number("roughness", 0.62m)])]),
        ],
        [
            Porsche with
            {
                Model = "930",
                Variant = "Turbo",
                BasePrice = 1,
                IsPublished = false,
                Bay = "Bay_02", // swaps with the BMW
                Specs = [new("power", "Horsepower", "https://example.com/old", Text: "a lot"), new("doors", "Doors", "https://example.com/old", Number: 2)],
                Views = [new("top", "Above", 10, 70, 5, 1, 50, AlongM: 1.14m, ShortLabel: "Up"), new("gone", "Gone", 0, 4, 7, 1.1m, 42)],
                Options = [new("paint-gone", 5), new("paint-lagoon-blue", 600, IsDefault: true), new("paint-signal-red", 10), new("finish-matte", 1, IsDefault: true)],
            },
            Bmw with { Bay = "Bay_01", Options = [new("paint-signal-red", 0, IsDefault: true)] },
            Lancia with { Slug = "mazda-rx7-1992", Bay = "Bay_Gone" }, // a car that left
        ],
        [Credit("911", "None", Porsche.Slug), Credit("M3 E30", "None", null), Credit("RX-7", "None", "mazda-rx7-1992")]);

    private static EffectSeed Colour(TargetKind kind, string name, string colour) => new(kind, name, EffectAction.Color, Color: colour);

    private static EffectSeed Number(string property, decimal number) => new(TargetKind.Material, "Body_Paint", EffectAction.Number, property, Number: number);

    public static CreditSeed Credit(string title, string changes, string? car) =>
        new(title, "Somebody", "https://example.com/" + title, "CC-BY-4.0", "https://creativecommons.org/licenses/by/4.0/", changes, new DateOnly(2026, 12, 17), car);
}
