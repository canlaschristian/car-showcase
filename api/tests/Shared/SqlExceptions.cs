using System.Reflection;
using Microsoft.Data.SqlClient;

namespace Showroom.Tests;

/// <summary>
/// Builds the errors that a local SQL Server never sends, such as 40613 from a sleeping Azure database.
/// SqlClient keeps its constructors to itself, so this needs reflection.
/// </summary>
internal static class SqlExceptions
{
    private const BindingFlags Hidden = BindingFlags.Instance | BindingFlags.Static | BindingFlags.NonPublic;

    public static SqlException WithNumber(int number, string message = "Made for a test.")
    {
        const byte state = 1;
        const byte severity = 20;

        var error = typeof(SqlError)
            .GetConstructor(Hidden, [typeof(int), typeof(byte), typeof(byte), typeof(string), typeof(string), typeof(string), typeof(int), typeof(Exception)])!
            .Invoke([number, state, severity, "test-server", message, "", 0, null]);

        var errors = Activator.CreateInstance(typeof(SqlErrorCollection), nonPublic: true)!;
        typeof(SqlErrorCollection).GetMethod("Add", Hidden)!.Invoke(errors, [error]);

        return (SqlException)typeof(SqlException)
            .GetMethod("CreateException", Hidden, [typeof(SqlErrorCollection), typeof(string)])!
            .Invoke(null, [errors, "16.0"])!;
    }
}
