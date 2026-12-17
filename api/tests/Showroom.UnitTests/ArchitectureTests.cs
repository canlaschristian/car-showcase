using ArchUnitNET.Loader;

namespace Showroom.UnitTests;

/// <summary>Borders inside the one API project that the compiler does not guard (ADR 3).</summary>
public class ArchitectureTests
{
    [Fact]
    public void Pricing_uses_nothing_but_plain_dotnet()
    {
        var api = new ArchLoader().LoadAssembly(typeof(Program).Assembly).Build();
        var pricing = api.Types.Where(type => IsIn(type.Namespace.FullName, "Showroom.Api.Pricing")).ToList();
        pricing.ShouldNotBeEmpty();

        // Not with the rules of ArchUnitNET: those say nothing about types from packages, so EF Core would pass.
        var used = pricing.SelectMany(type => type.Dependencies).Select(dependency => dependency.Target).Distinct();

        used.Where(type => !IsIn(type.Namespace.FullName, "Showroom.Api.Pricing") && !IsIn(type.Namespace.FullName, "System"))
            .Select(type => type.FullName)
            .ShouldBeEmpty();
    }

    private static bool IsIn(string name, string parent) => name == parent || name.StartsWith(parent + ".", StringComparison.Ordinal);
}
