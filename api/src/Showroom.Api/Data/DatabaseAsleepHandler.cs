using Microsoft.AspNetCore.Diagnostics;

namespace Showroom.Api.Data;

/// <summary>Answers for a database that cannot work right now, and tells the caller whether waiting helps.</summary>
internal sealed class DatabaseAsleepHandler(IProblemDetailsService problems) : IExceptionHandler
{
    public async ValueTask<bool> TryHandleAsync(HttpContext context, Exception exception, CancellationToken cancellationToken)
    {
        string title, detail;

        if (SqlErrors.IsWakingUp(exception))
        {
            title = "The database is waking up.";
            detail = "It sleeps when nobody needs it. Try again in ten seconds. It can take a minute.";
            context.Response.Headers.RetryAfter = "10";
        }
        else if (SqlErrors.IsAllowanceUsedUp(exception))
        {
            title = "The free database has used up this month's allowance.";
            detail = "It works again on the first of next month.";
        }
        else
        {
            return false;
        }

        context.Response.StatusCode = StatusCodes.Status503ServiceUnavailable;
        return await problems.TryWriteAsync(new()
        {
            HttpContext = context,
            ProblemDetails = { Status = StatusCodes.Status503ServiceUnavailable, Title = title, Detail = detail },
        });
    }
}
