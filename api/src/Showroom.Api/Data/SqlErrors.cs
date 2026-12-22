using Microsoft.Data.SqlClient;

namespace Showroom.Api.Data;

/// <summary>Tells SQL errors that pass by themselves from those that need somebody to act.</summary>
public static class SqlErrors
{
    /// <summary>The first connection to a sleeping database gets this error, and wakes it.</summary>
    private const int NotAvailable = 40613;

    /// <summary>The free database has used up its amount for this month and stays off until the next one.</summary>
    private const int AllowanceUsedUp = 42119;

    private static readonly HashSet<int> Passing =
    [
        NotAvailable,
        40615, // the firewall does not let this address in, or does not know its new rule yet
        40197, 40501, 49918, 49919, 49920, // Azure is busy or moves the database
        -2, 64, 121, 233, 258, 10060, // the connection timed out or broke
        10052, 10053, 10054, 10057, 10058, // it broke, and the moment decides which of these numbers arrives
        0, // the same on Linux, where SqlClient has no number for it
    ];

    public static bool IsWakingUp(Exception exception) => NumberOf(exception) == NotAvailable;

    public static bool IsAllowanceUsedUp(Exception exception) => NumberOf(exception) == AllowanceUsedUp;

    /// <summary>The row would repeat a key or a value that has to be unique.</summary>
    public static bool IsDuplicate(Exception exception) => NumberOf(exception) is 2601 or 2627;

    public static bool PassesByItself(Exception exception) => NumberOf(exception) is { } number && Passing.Contains(number);

    public static int? NumberOf(Exception exception) => Find(exception)?.Number;

    /// <summary>One line for the log. It never holds the connection string.</summary>
    public static string Describe(Exception exception) => Find(exception) is { } sql
        ? $"SQL error {sql.Number}: {sql.Message.ReplaceLineEndings(" ")}"
        : exception.Message;

    /// <summary>Looks inside too, because EF Core puts an InvalidOperationException around errors it takes for temporary.</summary>
    private static SqlException? Find(Exception? exception) =>
        exception is null ? null : exception as SqlException ?? Find(exception.InnerException);
}
