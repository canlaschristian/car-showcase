using System.Security.Cryptography;
using System.Text;
using Showroom.Api.Status;

namespace Showroom.Api.Security;

/// <summary>
/// Lets in only calls that come through the Cloudflare Worker. Otherwise anybody could call the API at its Azure address
/// and invent the visitor's address, which the Worker passes on.
/// </summary>
public static class WorkerSecretCheck
{
    private const string Header = "X-Worker-Secret";
    private const string Setting = "Worker:Secret";

    public static void UseWorkerSecretCheck(this WebApplication app)
    {
        var secret = app.Configuration[Setting];

        if (string.IsNullOrEmpty(secret))
        {
            // Only a message, not a stop: the build starts the program for a moment to write the OpenAPI file.
            app.Logger.LogError("The setting {Setting} is missing, so every call is refused.", Setting);
        }

        app.Use(async (context, next) =>
        {
            if (context.Request.Path == StatusEndpoints.HealthAddress || AreEqual(context.Request.Headers[Header], secret))
            {
                await next(context);
                return;
            }

            await Results
                .Problem("This address only answers calls that come through the website.", statusCode: StatusCodes.Status403Forbidden)
                .ExecuteAsync(context);
        });
    }

    /// <summary>Takes the same time for every wrong secret, so that nobody can find it letter by letter.</summary>
    private static bool AreEqual(string? given, string? secret) =>
        !string.IsNullOrEmpty(given)
        && !string.IsNullOrEmpty(secret)
        && CryptographicOperations.FixedTimeEquals(Encoding.UTF8.GetBytes(given), Encoding.UTF8.GetBytes(secret));
}
