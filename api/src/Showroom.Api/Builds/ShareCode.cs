using System.Security.Cryptography;

namespace Showroom.Api.Builds;

/// <summary>Makes a new share code. A service, so that a test can make two builds want the same one.</summary>
public delegate string NewShareCode();

/// <summary>
/// The end of a short link, such as <c>7kq2m9xt</c>. Its letters and digits leave out what people mix up: 0 and o, 1, i
/// and l. There are about 850 billion codes, and the next one cannot be guessed from the last.
/// </summary>
public static class ShareCode
{
    private const string Characters = "23456789abcdefghjkmnpqrstuvwxyz";
    private const int Length = 8;

    public static string New() => RandomNumberGenerator.GetString(Characters, Length);

    /// <summary>Whether it is worth a look into the database.</summary>
    public static bool IsPossible(string text) => text.Length == Length && text.All(Characters.Contains);
}
