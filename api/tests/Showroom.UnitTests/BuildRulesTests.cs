using Showroom.Api.Builds;
using Showroom.Api.Data;

namespace Showroom.UnitTests;

/// <summary>What a car can be saved with, and what the answer says when it cannot (section 2.7 of the plan).</summary>
public class BuildRulesTests
{
    private static readonly OptionGroup Paint = new() { Id = 1, Code = "paint", Label = "Paint", Control = OptionControl.Swatch, Part = OptionPart.Paint, ShownIn = ["side"], SortOrder = 1 };
    private static readonly OptionGroup Finish = new() { Id = 2, Code = "finish", Label = "Finish", Control = OptionControl.Segmented, Part = OptionPart.Paint, ShownIn = ["side"], SortOrder = 2 };

    private readonly Car porsche = new()
    {
        Slug = "porsche-911-turbo-1975",
        Make = "Porsche",
        Model = "911 Turbo",
        ModelYear = 1975,
        WallText = "911 TURBO",
        Blurb = "Turbocharged.",
        BasePrice = 148_000,
        AssetFolder = "porsche-911-turbo-1975/v1",
        Views = { View("side"), View("top") },
        Options =
        {
            Offer(11, Paint, "paint-signal-red", 0, isDefault: true),
            Offer(12, Paint, "paint-lagoon-blue", 650),
            Offer(21, Finish, "finish-gloss", 0, isDefault: true),
            Offer(22, Finish, "finish-matte", 2_100),
        },
    };

    [Theory]
    [InlineData("every group named", "finish-matte", "paint-lagoon-blue")]
    [InlineData("one group named", "paint-lagoon-blue")]
    [InlineData("no group named")]
    public void A_build_of_what_the_car_offers_is_fine(string what, params string[] codes)
    {
        BuildRules.ProblemsOf(porsche, Request(codes)).ShouldBeEmpty(what);
    }

    [Theory]
    [InlineData("rims-turbo", "paint-lagoon-blue", "rims-turbo")] // only another car offers it
    [InlineData("paint-signal-red", "paint-lagoon-blue", "paint-signal-red")] // the second paint is one too many
    [InlineData("paint-lagoon-blue", "paint-lagoon-blue", "paint-lagoon-blue")]
    [InlineData("PAINT-LAGOON-BLUE", "PAINT-LAGOON-BLUE")]
    public void An_option_that_the_car_cannot_have_is_named(string named, params string[] codes)
    {
        var problems = BuildRules.ProblemsOf(porsche, Request(codes));

        problems.Keys.ShouldBe(["optionCodes"]);
        problems["optionCodes"].ShouldHaveSingleItem().ShouldContain($"'{named}'");
    }

    [Fact]
    public void An_empty_place_in_the_list_is_no_option_either()
    {
        // JSON can hold a null where C# expects a text.
        BuildRules.ProblemsOf(porsche, Request([null!, ""]))["optionCodes"].Length.ShouldBe(2);
    }

    [Fact]
    public void A_view_that_the_car_does_not_have_is_named()
    {
        var problems = BuildRules.ProblemsOf(porsche, Request([]) with { ViewCode = "underneath" });

        problems.Keys.ShouldBe(["viewCode"]);
        problems["viewCode"].ShouldHaveSingleItem().ShouldContain("underneath");
    }

    [Fact]
    public void Everything_that_is_wrong_comes_in_one_answer()
    {
        var problems = BuildRules.ProblemsOf(porsche, Request(["rims-turbo", "sunroof-open"]) with { ViewCode = "underneath" });

        problems["optionCodes"].Length.ShouldBe(2);
        problems.Keys.ShouldBe(["optionCodes", "viewCode"], ignoreOrder: true);
    }

    [Fact]
    public void A_group_that_the_build_leaves_out_gets_the_default_of_the_car()
    {
        var choices = BuildRules.ChoicesOf(porsche, ["finish-matte"]);

        choices.Select(offer => offer.Option!.Code).ShouldBe(["paint-signal-red", "finish-matte"], ignoreOrder: true);
    }

    private static SaveBuildRequest Request(string[] codes) => new("porsche-911-turbo-1975", codes, "side");

    private static CarOption Offer(int id, OptionGroup group, string code, decimal price, bool isDefault = false) => new()
    {
        OptionId = id,
        Option = new() { Id = id, Code = code, Label = code, Group = group, OptionGroupId = group.Id },
        OptionGroupId = group.Id,
        Price = price,
        IsDefault = isDefault,
        SortOrder = 1,
    };

    private static CameraPreset View(string code) => new()
    {
        Code = code,
        Label = code,
        AzimuthDeg = 0,
        ElevationDeg = 4,
        DistanceM = 7,
        TargetHeightM = 1.1m,
        FovDeg = 42,
        SortOrder = 1,
    };
}
