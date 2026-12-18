using System.Text.Json;
using Showroom.Api.Pricing;
using Showroom.Tests;

namespace Showroom.UnitTests;

/// <summary>The API and the page have to get the same totals, so both test themselves with one file.</summary>
public class PriceCalculatorTests
{
    private static readonly PriceCases Shared = JsonSerializer.Deserialize<PriceCases>(
        File.ReadAllText(Path.Combine(ApiProject.Folder, "../../../shared/price-cases.json")), JsonSerializerOptions.Web)!;

    public static TheoryData<string> Cases => [.. Shared.Cases.Select(x => x.Name)];

    [Theory]
    [MemberData(nameof(Cases))]
    public void The_total_is_the_base_price_plus_one_option_per_group(string name)
    {
        var example = Shared.Cases.Single(x => x.Name == name);
        var car = Shared.Cars[example.Car];

        PriceCalculator.Total(car.BasePrice, car.Options, example.Chosen).ShouldBe(example.Total);
    }

    [Theory]
    [InlineData("rims-turbo")] // only another car offers it
    [InlineData("paint-signal-red", "paint-lagoon-blue")] // one car cannot have two paints
    public void A_choice_that_this_car_cannot_have_is_an_error_and_not_a_wrong_price(params string[] chosen)
    {
        var porsche = Shared.Cars["porsche"];

        Should.Throw<ArgumentException>(() => PriceCalculator.Total(porsche.BasePrice, porsche.Options, chosen))
            .Message.ShouldContain(chosen[^1]);
    }

    private sealed record PriceCases(Dictionary<string, PriceCar> Cars, List<PriceCase> Cases);

    private sealed record PriceCar(decimal BasePrice, List<PricedOption> Options);

    private sealed record PriceCase(string Name, string Car, List<string> Chosen, decimal Total);
}
