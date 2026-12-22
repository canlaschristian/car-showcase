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

    /// <summary>
    /// The code that somebody typed or copied, maybe in capitals or with the full stop of a sentence. Null for what can be
    /// none, which is not worth a look into the database.
    /// </summary>
    public static string? Read(string text)
    {
        var code = string.Concat(text.Where(char.IsAsciiLetterOrDigit)).ToLowerInvariant();

        return code.Length == Length && code.All(Characters.Contains) ? code : null;
    }
}
