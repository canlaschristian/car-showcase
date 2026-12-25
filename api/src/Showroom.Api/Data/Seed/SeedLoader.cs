using Microsoft.EntityFrameworkCore;

namespace Showroom.Api.Data.Seed;

/// <summary>
/// Makes the tables equal to the seed files, all in one transaction. A row that stays keeps its Id,
/// because saved builds point at it.
/// </summary>
public static class SeedLoader
{
    public static async Task LoadAsync(ShowroomDb db, SeedFiles files)
    {
        await using var transaction = await db.Database.BeginTransactionAsync();

        await MakeRoomAsync(db, files);
        db.ChangeTracker.Clear(); // that went past EF Core, so what it remembers may be gone
        await WriteAsync(db, files);

        await transaction.CommitAsync();
    }

    /// <summary>
    /// SQL Server checks every statement by itself. So two cars can only swap their bays when for a moment neither has one,
    /// two bays can only swap their numbers when both move out of the way first, and a row that others point at can only
    /// leave after them.
    /// </summary>
    private static async Task MakeRoomAsync(ShowroomDb db, SeedFiles files)
    {
        var cars = files.Cars.Select(car => car.Slug).ToList();
        var options = files.OptionGroups.SelectMany(group => group.Options, (group, option) => group.Code + "/" + option.Code).ToList();

        await db.Cars.ExecuteUpdateAsync(all => all.SetProperty(car => car.BayId, (int?)null));
        await db.CarOptions.ExecuteUpdateAsync(all => all.SetProperty(offer => offer.IsDefault, false));
        await db.Bays.ExecuteUpdateAsync(all => all.SetProperty(bay => bay.Sequence, bay => (byte)(255 - bay.Sequence)));

        await db.AssetCredits.Where(x => x.CarId != null && !cars.Contains(x.Car!.Slug)).ExecuteDeleteAsync();
        await db.Cars.Where(x => !cars.Contains(x.Slug)).ExecuteDeleteAsync();

        // An option that moved to another group leaves the old one here and enters the new one as a new row.
        await db.CarOptions.Where(x => !options.Contains(x.Option!.Group!.Code + "/" + x.Option.Code)).ExecuteDeleteAsync();
        await db.Options.Where(x => !options.Contains(x.Group!.Code + "/" + x.Code)).ExecuteDeleteAsync();
    }

    private static async Task WriteAsync(ShowroomDb db, SeedFiles files)
    {
        var bays = await MakeEqualAsync(db, files.Bays.Select(bay => new Bay { AnchorName = bay.AnchorName, Sequence = bay.Sequence }), x => x.AnchorName);

        var groups = await MakeEqualAsync(
            db,
            files.OptionGroups.Select((group, place) => new OptionGroup
            {
                Code = group.Code,
                Label = group.Label,
                ShortLabel = group.ShortLabel,
                Control = group.Control,
                Part = group.Part,
                ShownIn = group.ShownIn,
                HiddenHint = group.HiddenHint,
                SortOrder = OrderOf(place),
            }),
            x => x.Code);

        var options = await MakeEqualAsync(
            db,
            files.OptionGroups.SelectMany(group => group.Options, (group, option) => new Option
            {
                OptionGroupId = groups[group.Code].Id,
                Code = option.Code,
                Label = option.Label,
                SwatchHex = option.SwatchHex,
            }),
            x => x.Code);

        await MakeEqualAsync(
            db,
            files.OptionGroups.SelectMany(group => group.Options).SelectMany(option => option.Effects.Select((effect, place) => new OptionEffect
            {
                OptionId = options[option.Code].Id,
                TargetKind = effect.TargetKind,
                TargetName = effect.TargetName,
                Action = effect.Action,
                Property = effect.Property,
                ColorHex = effect.Color,
                NumberValue = effect.Number,
                AssetPath = effect.AssetPath,
                SortOrder = OrderOf(place),
            })),
            x => (x.OptionId, x.TargetKind, x.TargetName, x.Action, x.Property));

        var cars = await MakeEqualAsync(
            db,
            files.Cars.Select(car => new Car
            {
                Slug = car.Slug,
                Make = car.Make,
                Model = car.Model,
                Variant = car.Variant,
                ModelYear = car.Year,
                WallText = car.WallText,
                Blurb = car.Blurb,
                BasePrice = car.BasePrice,
                BayId = car.Bay is null ? null : bays[car.Bay].Id,
                AssetFolder = car.AssetFolder,
                IsPublished = car.IsPublished,
            }),
            x => x.Slug);

        await MakeEqualAsync(
            db,
            files.Cars.SelectMany(car => car.Specs.Select((spec, place) => new CarSpec
            {
                CarId = cars[car.Slug].Id,
                SpecKey = spec.Key,
                Label = spec.Label,
                NumberValue = spec.Number,
                TextValue = spec.Text,
                Unit = spec.Unit,
                SortOrder = OrderOf(place),
                IsHeadline = spec.IsHeadline,
                SourceUrl = spec.SourceUrl,
            })),
            x => (x.CarId, x.SpecKey));

        await MakeEqualAsync(
            db,
            files.Cars.SelectMany(car => car.Views.Select((view, place) => new CameraPreset
            {
                CarId = cars[car.Slug].Id,
                Code = view.Code,
                Label = view.Label,
                AzimuthDeg = view.AzimuthDeg,
                ElevationDeg = view.ElevationDeg,
                DistanceM = view.DistanceM,
                TargetHeightM = view.TargetHeightM,
                FovDeg = view.FovDeg,
                AlongM = view.AlongM,
                ShortLabel = view.ShortLabel,
                SortOrder = OrderOf(place),
            })),
            x => (x.CarId, x.Code));

        await MakeEqualAsync(
            db,
            files.Cars.SelectMany(car => car.Options.Select((offer, place) => new CarOption
            {
                CarId = cars[car.Slug].Id,
                OptionId = options[offer.Code].Id,
                OptionGroupId = options[offer.Code].OptionGroupId,
                Price = offer.Price,
                IsDefault = offer.IsDefault,
                SortOrder = OrderOf(place),
            })),
            x => (x.CarId, x.OptionId));

        await MakeEqualAsync(
            db,
            files.Credits.Select(credit => new AssetCredit
            {
                CarId = credit.Car is null ? null : cars[credit.Car].Id,
                Title = credit.Title,
                AuthorName = credit.AuthorName,
                SourceUrl = credit.SourceUrl,
                LicenceCode = credit.LicenceCode,
                LicenceUrl = credit.LicenceUrl,
                ChangesMade = credit.ChangesMade,
                RetrievedOn = credit.RetrievedOn,
            }),
            x => (x.CarId, x.Title, x.SourceUrl));
    }

    /// <summary>The first in a file gets 1.</summary>
    private static byte OrderOf(int place) => checked((byte)(place + 1));

    /// <summary>Makes one table hold exactly the wanted rows, and writes only what differs.</summary>
    /// <param name="key">What makes it the same row, whatever its Id is.</param>
    private static async Task<Dictionary<TKey, TRow>> MakeEqualAsync<TRow, TKey>(ShowroomDb db, IEnumerable<TRow> wanted, Func<TRow, TKey> key)
        where TRow : class
        where TKey : notnull
    {
        var gone = await db.Set<TRow>().ToDictionaryAsync(key);
        var rows = new Dictionary<TKey, TRow>();

        foreach (var row in wanted)
        {
            if (gone.Remove(key(row), out var existing))
            {
                rows.Add(key(row), existing);
                var columns = db.Entry(existing).Properties.Where(x => !x.Metadata.IsKey() && !x.Metadata.IsShadowProperty());
                foreach (var column in columns)
                {
                    column.CurrentValue = column.Metadata.PropertyInfo!.GetValue(row);
                }
            }
            else
            {
                rows.Add(key(row), row);
                db.Add(row);
            }
        }

        db.RemoveRange(gone.Values);
        await db.SaveChangesAsync();
        return rows;
    }
}
