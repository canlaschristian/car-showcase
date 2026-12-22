using System.Linq.Expressions;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.EntityFrameworkCore;
using Showroom.Api.Data;
using Showroom.Api.Pricing;

namespace Showroom.Api.Builds;

/// <summary>Saves a car with its options behind a short link, and opens it again (section 2.7 of the plan).</summary>
public static class BuildEndpoints
{
    /// <summary>A new share code exists already about once in a billion builds, so more tries than these mean another mistake.</summary>
    private const int Tries = 5;

    public static void MapBuildEndpoints(this IEndpointRouteBuilder routes)
    {
        routes.MapPut("/api/v1/builds/{id:guid}", SaveAsync)
            .RequireRateLimiting(SaveLimit.Policy)
            .ProducesProblem(StatusCodes.Status409Conflict)
            .ProducesProblem(StatusCodes.Status429TooManyRequests)
            .ProducesProblem(StatusCodes.Status503ServiceUnavailable)
            .WithName("saveBuild")
            .WithTags("Builds")
            .WithSummary("Saves a car with its options at the prices of today. The caller makes the id, so sending it twice saves it once");

        routes.MapGet("/api/v1/builds/by-code/{shareCode}", GetAsync)
            .ProducesProblem(StatusCodes.Status404NotFound)
            .ProducesProblem(StatusCodes.Status503ServiceUnavailable)
            .WithName("getBuild")
            .WithTags("Builds")
            .WithSummary("The saved build behind a short link, with the prices of the day it was saved");
    }

    private static async Task<Results<Created<BuildDto>, Ok<BuildDto>, ValidationProblem, ProblemHttpResult>> SaveAsync(
        Guid id, SaveBuildRequest request, ShowroomDb db, NewShareCode newShareCode, CancellationToken cancellationToken)
    {
        for (var attempt = 1; ; attempt++)
        {
            // First, because a repeat gets its build whatever has happened to the catalogue since.
            if (await FindAsync(db, build => build.Id == id, cancellationToken) is { } stored)
            {
                return IsSame(stored, request)
                    ? TypedResults.Ok(DtoOf(stored))
                    : TypedResults.Problem("A saved build never changes. Save the other one with an id of its own.", statusCode: StatusCodes.Status409Conflict, title: "This id belongs to another build.");
            }

            var car = await db.Cars
                .Include(car => car.Views)
                .Include(car => car.Options).ThenInclude(offer => offer.Option!.Group)
                .AsSplitQuery()
                .SingleOrDefaultAsync(car => car.Slug == request.CarSlug && car.IsPublished, cancellationToken);

            var problems = car is null
                ? new() { ["carSlug"] = [$"There is no car '{request.CarSlug}' in the showroom."] }
                : BuildRules.ProblemsOf(car, request);
            if (car is null || problems.Count > 0)
            {
                return TypedResults.ValidationProblem(problems);
            }

            var build = NewBuild(id, newShareCode(), car, request);
            db.Builds.Add(build);
            try
            {
                await db.SaveChangesAsync(cancellationToken);
                return TypedResults.Created($"/api/v1/builds/by-code/{build.ShareCode}", DtoOf(build));
            }
            catch (DbUpdateException exception) when (SqlErrors.IsDuplicate(exception) && attempt < Tries)
            {
                // The same request was a moment faster, and the next look finds its build. Or the share code exists
                // already, and the next build gets another.
                db.ChangeTracker.Clear();
            }
        }
    }

    private static async Task<Results<Ok<BuildDto>, NotFound>> GetAsync(string shareCode, ShowroomDb db, CancellationToken cancellationToken) =>
        ShareCode.Read(shareCode) is { } code && await FindAsync(db, build => build.ShareCode == code, cancellationToken) is { } build
            ? TypedResults.Ok(DtoOf(build))
            : TypedResults.NotFound();

    private static Task<Build?> FindAsync(ShowroomDb db, Expression<Func<Build, bool>> which, CancellationToken cancellationToken) => db.Builds.AsNoTracking()
        .Include(build => build.Car)
        .Include(build => build.Options).ThenInclude(choice => choice.Offer!.Option!.Group)
        .SingleOrDefaultAsync(which, cancellationToken);

    /// <summary>Whether a request asks for what is stored. An option that it leaves out has to be the default of the car.</summary>
    private static bool IsSame(Build stored, SaveBuildRequest request)
    {
        var codes = stored.Options.Select(choice => choice.Offer!.Option!.Code);

        return stored.Car!.Slug == request.CarSlug
            && stored.CameraCode == request.ViewCode
            && request.OptionCodes.All(codes.Contains)
            && stored.Options.All(choice => choice.Offer!.IsDefault || request.OptionCodes.Contains(choice.Offer.Option!.Code));
    }

    private static Build NewBuild(Guid id, string shareCode, Car car, SaveBuildRequest request)
    {
        var offered = car.Options.Select(offer => new PricedOption(offer.Option!.Group!.Code, offer.Option.Code, offer.Price, offer.IsDefault)).ToList();

        return new()
        {
            Id = id,
            ShareCode = shareCode,
            CarId = car.Id,
            CameraCode = request.ViewCode,
            TotalPrice = PriceCalculator.Total(car.BasePrice, offered, request.OptionCodes),
            Options =
            [
                .. BuildRules.ChoicesOf(car, request.OptionCodes).Select(offer => new BuildOption
                {
                    OptionGroupId = offer.OptionGroupId,
                    OptionId = offer.OptionId,
                    CarId = car.Id,
                    PriceAtSave = offer.Price,
                }),
            ],
        };
    }

    /// <summary>What the total holds besides the options was the base price of that day.</summary>
    private static BuildDto DtoOf(Build build) => new(
        build.ShareCode,
        build.Car!.Slug,
        build.CameraCode,
        [
            .. build.Options
                .Select(choice => (choice.Offer!.Option, choice.PriceAtSave))
                .OrderBy(line => line.Option!.Group!.SortOrder)
                .Select(line => new BuildLineDto(line.Option!.Group!.Code, line.Option.Code, line.Option.Label, line.PriceAtSave)),
        ],
        build.TotalPrice - build.Options.Sum(choice => choice.PriceAtSave),
        build.TotalPrice,
        build.CreatedAtUtc);
}
