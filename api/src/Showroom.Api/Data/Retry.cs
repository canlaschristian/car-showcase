namespace Showroom.Api.Data;

/// <summary>Repeats work on the database until it can be reached.</summary>
public static class Retry
{
    /// <summary>A sleeping database needs up to a minute, a new firewall rule up to five.</summary>
    private static readonly TimeSpan KeepTrying = TimeSpan.FromMinutes(5);

    private static readonly TimeSpan Pause = TimeSpan.FromSeconds(10);

    public static async Task WhileUnavailableAsync(Func<Task> work, TimeProvider clock, ILogger logger)
    {
        var start = clock.GetTimestamp();

        for (var attempt = 1; ; attempt++)
        {
            try
            {
                await work();
                return;
            }
            catch (Exception exception) when (SqlErrors.PassesByItself(exception) && clock.GetElapsedTime(start) < KeepTrying)
            {
                logger.LogInformation(
                    "Attempt {Attempt}: the database cannot be reached yet (SQL error {Number}). Next attempt in {Seconds} seconds.",
                    attempt,
                    SqlErrors.NumberOf(exception),
                    Pause.TotalSeconds);
                await Task.Delay(Pause, clock);
            }
        }
    }
}
