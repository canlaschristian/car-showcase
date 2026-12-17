namespace Showroom.Api.Status;

/// <summary>Finds the commit that this program was built from.</summary>
public static class LiveCommit
{
    private const int ShortLength = 7;

    /// <param name="informationalVersion">The .NET SDK writes the commit behind a plus sign, for example <c>1.0.0+3ff66f4a…</c>.</param>
    public static string From(string? informationalVersion)
    {
        var commit = informationalVersion?.Split('+', 2).ElementAtOrDefault(1);
        return commit is { Length: >= ShortLength } ? commit[..ShortLength] : "unknown";
    }
}
