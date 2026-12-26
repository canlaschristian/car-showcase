using Microsoft.EntityFrameworkCore;
using Showroom.Api.Data;

namespace Showroom.Api.Catalogue;

public static class CatalogueEndpoints
{
    public static void MapCatalogueEndpoints(this IEndpointRouteBuilder routes)
    {
        routes.MapGet("/api/v1/showroom", GetShowroomAsync)
            .Cached()
            .WithName("getShowroom")
            .WithTags("Catalogue")
            .WithSummary("The bays in order, each with the card of its car");

        routes.MapGet("/api/v1/cars/{slug}", GetCarAsync)
            .Cached()
            .ProducesProblem(StatusCodes.Status404NotFound)
            .WithName("getCar")
            .WithTags("Catalogue")
            .WithSummary("Figures, views and options of one car, with prices and effects");
    }

    private static async Task<ShowroomDto> GetShowroomAsync(ShowroomDb db, CancellationToken cancellationToken)
    {
        var cars = await db.Cars.AsNoTracking()
            .Include(car => car.Bay)
            .Include(car => car.Specs)
            .Where(car => car.IsPublished && car.Bay != null)
            .OrderBy(car => car.Bay!.Sequence)
            .ToListAsync(cancellationToken);

        return new([.. cars.Select(car => new BayDto(car.Bay!.AnchorName, car.Bay.Sequence, CardOf(car)))]);
    }

    private static async Task<CarDto?> GetCarAsync(string slug, ShowroomDb db, CancellationToken cancellationToken)
    {
        var car = await db.Cars.AsNoTracking()
            .Include(car => car.Specs)
            .Include(car => car.Views)
            .Include(car => car.Options).ThenInclude(offer => offer.Option!.Group)
            .Include(car => car.Options).ThenInclude(offer => offer.Option!.Effects)
            .AsSplitQuery() // one query would multiply specifications, views and options with each other
            .SingleOrDefaultAsync(car => car.Slug == slug && car.IsPublished, cancellationToken);

        return car is null ? null : new CarDto(
            CardOf(car),
            SpecsOf(car.Specs),
            [.. car.Views.OrderBy(view => view.SortOrder).Select(view => new CarViewDto(
                view.Code, view.Label, view.ShortLabel, view.AzimuthDeg, view.ElevationDeg, view.DistanceM, view.TargetHeightM, view.FovDeg, view.AlongM))],
            GroupsOf(car.Options));
    }

    private static CarCardDto CardOf(Car car) => new(
        car.Slug,
        car.Make,
        car.Model,
        car.Variant,
        car.ModelYear,
        car.WallText,
        car.Blurb,
        car.BasePrice,
        car.AssetFolder,
        SpecsOf(car.Specs.Where(spec => spec.IsHeadline)));

    private static List<SpecDto> SpecsOf(IEnumerable<CarSpec> specs) =>
        [.. specs.OrderBy(spec => spec.SortOrder).Select(spec => new SpecDto(spec.SpecKey, spec.Label, spec.NumberValue, spec.TextValue, spec.Unit, spec.SourceUrl))];

    private static List<OptionGroupDto> GroupsOf(IEnumerable<CarOption> offers) =>
    [
        .. offers
            .GroupBy(offer => offer.OptionGroupId, (_, offers) => (Group: offers.First().Option!.Group!, Offers: offers.OrderBy(offer => offer.SortOrder)))
            .OrderBy(x => x.Group.SortOrder)
            .Select(x => new OptionGroupDto(
                x.Group.Code, x.Group.Label, x.Group.ShortLabel, x.Group.Control, x.Group.Part, x.Group.ShownIn, x.Group.HiddenHint, [.. x.Offers.Select(OptionOf)])),
    ];

    private static OptionDto OptionOf(CarOption offer) => new(
        offer.Option!.Code,
        offer.Option.Label,
        offer.Option.SwatchHex,
        offer.Price,
        offer.IsDefault,
        [.. offer.Option.Effects.OrderBy(effect => effect.SortOrder).Select(effect => new OptionEffectDto(
            effect.TargetKind, effect.TargetName, effect.Action, effect.Property, effect.ColorHex, effect.NumberValue, effect.AssetPath))]);
}
