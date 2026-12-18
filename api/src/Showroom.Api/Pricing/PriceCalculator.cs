namespace Showroom.Api.Pricing;

/// <summary>An option as one car offers it.</summary>
public sealed record PricedOption(string GroupCode, string Code, decimal Price, bool IsDefault);

public static class PriceCalculator
{
    /// <summary>The base price plus one option per group. A group without a choice gets the car's default.</summary>
    /// <param name="chosen">Codes of options.</param>
    /// <exception cref="ArgumentException">The car does not offer an option, or a group has two.</exception>
    public static decimal Total(decimal basePrice, IReadOnlyCollection<PricedOption> offered, IReadOnlyCollection<string> chosen)
    {
        var choices = new Dictionary<string, PricedOption>();

        foreach (var code in chosen)
        {
            var option = offered.FirstOrDefault(x => x.Code == code)
                ?? throw new ArgumentException($"This car does not offer {code}.", nameof(chosen));

            if (!choices.TryAdd(option.GroupCode, option))
            {
                throw new ArgumentException($"The group {option.GroupCode} has a choice already, so {code} is one too many.", nameof(chosen));
            }
        }

        return basePrice + offered
            .GroupBy(x => x.GroupCode)
            .Sum(group => choices.GetValueOrDefault(group.Key, group.Single(x => x.IsDefault)).Price);
    }
}
