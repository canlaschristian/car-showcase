using Showroom.Api.Data;

namespace Showroom.Api.Builds;

/// <summary>What a car can be saved with (section 2.7 of the plan). The database refuses the same, but cannot say it as clearly.</summary>
public static class BuildRules
{
    /// <summary>What is wrong with a request, by the part of it. Each line names the wrong code. Empty when all is well.</summary>
    public static Dictionary<string, string[]> ProblemsOf(Car car, SaveBuildRequest request)
    {
        var problems = new Dictionary<string, string[]>();

        var options = OptionProblemsOf(car, request.OptionCodes).ToArray();
        if (options.Length > 0)
        {
            problems.Add("optionCodes", options);
        }

        if (car.Views.All(view => view.Code != request.ViewCode))
        {
            problems.Add("viewCode", [$"The {car.Model} has no view '{request.ViewCode}'."]);
        }

        return problems;
    }

    /// <summary>One option for each group: the one that the build names, or the default of the car.</summary>
    public static List<CarOption> ChoicesOf(Car car, IReadOnlyCollection<string> codes) =>
    [
        .. car.Options
            .GroupBy(offer => offer.OptionGroupId)
            .Select(group => group.FirstOrDefault(offer => codes.Contains(offer.Option!.Code)) ?? group.Single(offer => offer.IsDefault)),
    ];

    private static IEnumerable<string> OptionProblemsOf(Car car, IEnumerable<string> codes)
    {
        var groups = new HashSet<int>();

        foreach (var code in codes)
        {
            if (car.Options.FirstOrDefault(offer => offer.Option!.Code == code) is not { } offer)
            {
                yield return $"The {car.Model} does not offer the option '{code}'.";
            }
            else if (!groups.Add(offer.OptionGroupId))
            {
                yield return $"The build has two options of the group '{offer.Option!.Group!.Code}', so '{code}' is one too many.";
            }
        }
    }
}
