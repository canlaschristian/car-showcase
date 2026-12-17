using System.Runtime.CompilerServices;

namespace Showroom.Tests;

/// <summary>The API project as it is in the repository, with its seed files.</summary>
internal static class ApiProject
{
    public static string Folder { get; } = Path.GetFullPath(Path.Combine(ThisFolder(), "../../src/Showroom.Api"));

    public static string SeedFolder { get; } = Path.Combine(Folder, "Data", "Seed");

    private static string ThisFolder([CallerFilePath] string path = "") => Path.GetDirectoryName(path)!;
}
