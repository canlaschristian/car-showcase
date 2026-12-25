using System.Net;
using System.Net.Sockets;
using System.Threading.RateLimiting;

namespace Showroom.Api.Builds;

/// <summary>
/// Ten saves a minute for each visitor. The Worker passes on their address, which stays in memory for as long as it
/// counts, and goes neither into the log nor into the database (rule 9 in CLAUDE.md). At most one instance of the API
/// runs, so one memory is enough.
/// </summary>
public static class SaveLimit
{
    public const string Policy = "saving";

    private const string VisitorAddress = "X-Visitor-Address";

    /// <summary>The share of an IPv6 address that belongs to one home. The rest of it changes from device to device, and as often as one likes.</summary>
    private const int BytesOfAHome = 8;

    public static void AddSaveLimit(this IServiceCollection services) => services.AddRateLimiter(limiter =>
    {
        limiter.OnRejected = async (context, _) => await Results
            .Problem("Save it again in a minute.", statusCode: StatusCodes.Status429TooManyRequests, title: "Ten saves a minute is the limit.")
            .ExecuteAsync(context.HttpContext);
        limiter.AddPolicy(Policy, context => RateLimitPartition.GetSlidingWindowLimiter(VisitorOf(context), _ => new()
        {
            PermitLimit = 10,
            Window = TimeSpan.FromMinutes(1),
            SegmentsPerWindow = 60, // a save counts for 59 to 60 seconds
        }));
    });

    /// <summary>Who saves, as far as the limit cares. Without an address everybody shares one limit, so that it can only get stricter.</summary>
    private static string VisitorOf(HttpContext context)
    {
        if (!IPAddress.TryParse(context.Request.Headers[VisitorAddress], out var address))
        {
            return "";
        }

        if (address.IsIPv4MappedToIPv6)
        {
            address = address.MapToIPv4();
        }

        return address.AddressFamily == AddressFamily.InterNetworkV6
            ? Convert.ToHexString(address.GetAddressBytes().AsSpan(0, BytesOfAHome))
            : address.ToString();
    }
}
