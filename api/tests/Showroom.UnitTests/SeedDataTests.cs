using Showroom.Api.Data;
using Showroom.Api.Data.Seed;
using Showroom.Tests;

namespace Showroom.UnitTests;

/// <summary>Rules for the seed files that SQL Server cannot check (sections 2.6 and 2.8 of the plan).</summary>
public class SeedDataTests
{
    private static readonly SeedFiles Files = SeedFiles.Read(ApiProject.SeedFolder);

    private static readonly Dictionary<string, string> GroupOf =
        Files.OptionGroups.SelectMany(group => group.Options, (group, option) => (group, option)).ToDictionary(x => x.option.Code, x => x.group.Code);

    public static TheoryData<string> Cars => [.. Files.Cars.Select(car => car.Slug)];

    public static TheoryData<string> Groups => [.. Files.OptionGroups.Select(group => group.Code)];

    [Theory]
    [MemberData(nameof(Groups))]
    public void All_options_in_a_group_change_the_same_settings(string code)
    {
        // Otherwise something of the last option would stay on the car when a visitor chooses another one.
        var options = Files.OptionGroups.Single(group => group.Code == code).Options;

        foreach (var option in options)
        {
            option.Effects.Select(Setting).Order().ShouldBe(options[0].Effects.Select(Setting).Order(), option.Code);
        }
    }

    [Fact]
    public void No_two_groups_change_the_same_setting_of_the_same_target()
    {
        // Otherwise the car would look different depending on the order of the clicks.
        var settings = Files.OptionGroups.SelectMany(group => group.Options.SelectMany(option => option.Effects).Select(Setting).Distinct());

        settings.ShouldBeUnique();
    }

    [Fact]
    public void Every_option_shown_as_a_swatch_has_a_colour()
    {
        var swatches = Files.OptionGroups.Where(group => group.Control == OptionControl.Swatch).SelectMany(group => group.Options);

        swatches.Where(option => option.SwatchHex is null).Select(option => option.Code).ShouldBeEmpty();
    }

    [Theory]
    [MemberData(nameof(Groups))]
    public void A_group_that_a_view_hides_says_where_it_is(string code)
    {
        // Otherwise the words on the picture, such as "Red calipers: behind the rims", would end in the middle.
        var group = Files.OptionGroups.Single(group => group.Code == code);
        var hiding = Files.Cars.SelectMany(car => car.Views).Select(view => view.Code).Except(group.ShownIn);

        (group.HiddenHint is not null).ShouldBe(hiding.Any());
    }

    [Theory]
    [MemberData(nameof(Groups))]
    public void A_group_that_a_view_hides_offers_first_one_that_a_button_can_name(string code)
    {
        // The button says "Look closer" for the close view, and "See the rear" for another one. "See the three-quarter" is no English.
        var group = Files.OptionGroups.Single(group => group.Code == code);

        if (group.HiddenHint is not null)
        {
            group.ShownIn[0].ShouldBeOneOf("front", "side", "rear", "detail");
        }
    }

    [Fact]
    public void A_short_name_is_shorter_than_the_whole_one()
    {
        // It stands in its place where a screen is small.
        var names = Files.OptionGroups.Select(group => (group.Label, group.ShortLabel))
            .Concat(Files.Cars.SelectMany(car => car.Views).Select(view => (view.Label, view.ShortLabel)));

        names.Where(name => name.ShortLabel?.Length >= name.Label.Length).ShouldBeEmpty();
    }

    [Theory]
    [MemberData(nameof(Cars))]
    public void Every_car_calls_its_views_by_the_same_names(string slug)
    {
        // Each file writes them down again, and the buttons should not change their words from car to car.
        Names(Car(slug)).ShouldBe(Names(Files.Cars[0]));

        static IEnumerable<(string, string, string?)> Names(CarSeed car) => car.Views.Select(view => (view.Code, view.Label, view.ShortLabel));
    }

    [Theory]
    [MemberData(nameof(Cars))]
    public void A_car_has_exactly_one_default_in_every_group(string slug)
    {
        var defaults = Car(slug).Options.Where(option => option.IsDefault).Select(option => GroupOf[option.Code]);

        defaults.Order().ShouldBe(Files.OptionGroups.Select(group => group.Code).Order());
    }

    [Theory]
    [MemberData(nameof(Cars))]
    public void Every_car_has_a_paint_that_no_other_car_has(string slug)
    {
        // With the same paints on every car, choosing one would be the same five times.
        var ofOthers = Files.Cars.Where(car => car.Slug != slug).SelectMany(Paints);

        Paints(Car(slug)).Except(ofOthers).ShouldNotBeEmpty();

        static IEnumerable<string> Paints(CarSeed car) => car.Options.Select(option => option.Code).Where(code => GroupOf[code] == "paint");
    }

    [Theory]
    [MemberData(nameof(Cars))]
    public void The_default_options_cost_nothing(string slug)
    {
        // The page says "From $148,000" and "standard". With a default that costs extra, both would be wrong.
        Car(slug).Options.Where(option => option.IsDefault && option.Price != 0).Select(option => option.Code).ShouldBeEmpty();
    }

    [Theory]
    [MemberData(nameof(Cars))]
    public void What_lights_the_hall_and_not_the_car_costs_nothing(string slug)
    {
        // The light around the car and the wall behind it stay here when somebody drives the car away.
        Car(slug).Options.Where(option => GroupOf[option.Code] is "accent" or "wall" && option.Price != 0).Select(option => option.Code).ShouldBeEmpty();
    }

    [Theory]
    [MemberData(nameof(Cars))]
    public void A_switch_offers_on_first_and_then_off_for_free(string slug)
    {
        // The page takes the first option for "on", and shows no price for the second one (toggle.ts).
        foreach (var group in Files.OptionGroups.Where(group => group.Control == OptionControl.Toggle))
        {
            var offers = Car(slug).Options.Where(option => GroupOf[option.Code] == group.Code).ToList();

            offers.Select(option => option.Code).ShouldBe([$"{group.Code}-on", $"{group.Code}-off"]);
            offers[1].Price.ShouldBe(0, group.Code);
        }
    }

    [Theory]
    [MemberData(nameof(Cars))]
    public void A_car_has_all_six_views_in_the_order_of_their_keys(string slug)
    {
        Car(slug).Views.Select(view => view.Code).ShouldBe(["three-quarter", "front", "side", "rear", "top", "detail"]);
    }

    [Theory]
    [MemberData(nameof(Cars))]
    public void Only_the_view_of_the_wheels_says_where_the_front_axle_is(string slug)
    {
        Car(slug).Views.Where(view => view.AlongM != 0).Select(view => view.Code).ShouldBe(["detail"]);
    }

    [Theory]
    [MemberData(nameof(Cars))]
    public void The_page_of_a_car_shows_three_figures_large(string slug)
    {
        Car(slug).Specs.Where(spec => spec.IsHeadline).Select(spec => spec.Key).ShouldBe(["power", "zero-to-100", "weight"]);
    }

    [Theory]
    [MemberData(nameof(Cars))]
    public void Every_figure_links_to_a_page_that_proves_it(string slug)
    {
        Car(slug).Specs.Where(spec => !IsWebPage(spec.SourceUrl)).Select(spec => spec.Key).ShouldBeEmpty();
    }

    [Theory]
    [MemberData(nameof(Cars))]
    public void Prices_are_whole_dollars(string slug)
    {
        Car(slug).Options.Select(option => option.Price).Append(Car(slug).BasePrice).ShouldAllBe(price => decimal.IsInteger(price));
    }

    [Theory]
    [MemberData(nameof(Cars))]
    public void A_published_car_credits_the_author_of_its_model(string slug)
    {
        if (Car(slug).IsPublished)
        {
            Files.Credits.Where(credit => credit.Car == slug).ShouldNotBeEmpty();
        }
    }

    private static CarSeed Car(string slug) => Files.Cars.Single(car => car.Slug == slug);

    private static string Setting(EffectSeed effect) => $"{effect.TargetKind} {effect.TargetName} {effect.Action} {effect.Property}";

    private static bool IsWebPage(string url) => Uri.TryCreate(url, UriKind.Absolute, out var page) && page.Scheme == "https";
}
