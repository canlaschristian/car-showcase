using Microsoft.EntityFrameworkCore;

namespace Showroom.Api.Data;

/// <summary>
/// The tables of the catalogue (docs/catalogue.md). Every rule that SQL Server can check is in the database,
/// so that no program and no person can write a catalogue that the showroom cannot show.
/// </summary>
public sealed class ShowroomDb(DbContextOptions<ShowroomDb> options) : DbContext(options)
{
    private const string Hex = "'#[0-9A-Fa-f][0-9A-Fa-f][0-9A-Fa-f][0-9A-Fa-f][0-9A-Fa-f][0-9A-Fa-f]'";

    public DbSet<Bay> Bays => Set<Bay>();

    public DbSet<Car> Cars => Set<Car>();

    public DbSet<CarSpec> CarSpecs => Set<CarSpec>();

    public DbSet<CameraPreset> CameraPresets => Set<CameraPreset>();

    public DbSet<OptionGroup> OptionGroups => Set<OptionGroup>();

    public DbSet<Option> Options => Set<Option>();

    public DbSet<OptionEffect> OptionEffects => Set<OptionEffect>();

    public DbSet<CarOption> CarOptions => Set<CarOption>();

    public DbSet<AssetCredit> AssetCredits => Set<AssetCredit>();

    public DbSet<Build> Builds => Set<Build>();

    public DbSet<BuildOption> BuildOptions => Set<BuildOption>();

    protected override void ConfigureConventions(ModelConfigurationBuilder configurationBuilder)
    {
        configurationBuilder.Properties<OptionControl>().HaveConversion<EnumAsWord<OptionControl>>();
        configurationBuilder.Properties<OptionPart>().HaveConversion<EnumAsWord<OptionPart>>();
        configurationBuilder.Properties<TargetKind>().HaveConversion<EnumAsWord<TargetKind>>();
        configurationBuilder.Properties<EffectAction>().HaveConversion<EnumAsWord<EffectAction>>();
    }

    protected override void OnModelCreating(ModelBuilder modelBuilder)
    {
        modelBuilder.UseNamedDefaultConstraints();

        modelBuilder.Entity<Bay>(bay =>
        {
            bay.Property(x => x.AnchorName).HasMaxLength(40).IsUnicode(false);
            bay.HasIndex(x => x.AnchorName).IsUnique().HasDatabaseName("UQ_Bays_AnchorName");
            bay.HasIndex(x => x.Sequence).IsUnique().HasDatabaseName("UQ_Bays_Sequence");
        });

        modelBuilder.Entity<Car>(car =>
        {
            car.Property(x => x.Slug).HasMaxLength(60).IsUnicode(false);
            car.Property(x => x.Make).HasMaxLength(40);
            car.Property(x => x.Model).HasMaxLength(60);
            car.Property(x => x.Variant).HasMaxLength(60);
            car.Property(x => x.WallText).HasMaxLength(16);
            car.Property(x => x.Blurb).HasMaxLength(280);
            car.Property(x => x.BasePrice).HasPrecision(12, 2);
            car.Property(x => x.AssetFolder).HasMaxLength(80).IsUnicode(false);
            car.Property(x => x.IsPublished).HasDefaultValue(false);
            car.Property<byte[]>("RowVersion").IsRequired().IsRowVersion(); // only EF Core reads it, to notice a change by somebody else
            car.HasIndex(x => x.Slug).IsUnique().HasDatabaseName("UQ_Cars_Slug");
            car.HasIndex(x => x.BayId).IsUnique().HasDatabaseName("UX_Cars_BayId"); // one car per bay, any number without one
            car.HasOne(x => x.Bay).WithOne().HasForeignKey<Car>(x => x.BayId).HasConstraintName("FK_Cars_Bays");
            car.ToTable(table => table.HasCheckConstraint("CK_Cars_BasePrice", "[BasePrice] >= 0"));
        });

        modelBuilder.Entity<CarSpec>(spec =>
        {
            spec.HasKey(x => new { x.CarId, x.SpecKey });
            spec.Property(x => x.SpecKey).HasMaxLength(30).IsUnicode(false);
            spec.Property(x => x.Label).HasMaxLength(40);
            spec.Property(x => x.NumberValue).HasPrecision(9, 2);
            spec.Property(x => x.TextValue).HasMaxLength(80);
            spec.Property(x => x.Unit).HasMaxLength(12);
            spec.Property(x => x.IsHeadline).HasDefaultValue(false);
            spec.Property(x => x.SourceUrl).HasMaxLength(300);
            spec.HasOne<Car>().WithMany(x => x.Specs).HasForeignKey(x => x.CarId).HasConstraintName("FK_CarSpecs_Cars");
            spec.ToTable(table => table.HasCheckConstraint(
                "CK_CarSpecs_OneValue",
                "([NumberValue] IS NULL AND [TextValue] IS NOT NULL) OR ([NumberValue] IS NOT NULL AND [TextValue] IS NULL)"));
        });

        modelBuilder.Entity<CameraPreset>(view =>
        {
            view.HasKey(x => new { x.CarId, x.Code });
            view.Property(x => x.Code).HasMaxLength(20).IsUnicode(false);
            view.Property(x => x.Label).HasMaxLength(30);
            view.Property(x => x.ShortLabel).HasMaxLength(10);
            view.Property(x => x.AzimuthDeg).HasPrecision(6, 2);
            view.Property(x => x.ElevationDeg).HasPrecision(5, 2);
            view.Property(x => x.DistanceM).HasPrecision(5, 2);
            view.Property(x => x.TargetHeightM).HasPrecision(4, 2);
            view.Property(x => x.FovDeg).HasPrecision(4, 1);
            view.Property(x => x.AlongM).HasPrecision(4, 2).HasDefaultValue(0m);
            view.HasOne<Car>().WithMany(x => x.Views).HasForeignKey(x => x.CarId).HasConstraintName("FK_CameraPresets_Cars");
            view.ToTable(table => table.HasCheckConstraint(
                "CK_CameraPresets_Range",
                "[ElevationDeg] BETWEEN 0 AND 89 AND [DistanceM] BETWEEN 1 AND 15 AND [FovDeg] BETWEEN 15 AND 75 AND [AlongM] BETWEEN 0 AND 3"));
        });

        modelBuilder.Entity<OptionGroup>(group =>
        {
            group.Property(x => x.Code).HasMaxLength(30).IsUnicode(false);
            group.Property(x => x.Label).HasMaxLength(40);
            group.Property(x => x.ShortLabel).HasMaxLength(20);
            group.Property(x => x.Control).HasMaxLength(12).IsUnicode(false);
            group.Property(x => x.Part).HasMaxLength(10).IsUnicode(false);
            group.Property(x => x.ShownIn).HasMaxLength(200).IsUnicode(false); // the whole list, because nothing points at one of its entries
            group.Property(x => x.HiddenHint).HasMaxLength(40);
            group.HasIndex(x => x.Code).IsUnique().HasDatabaseName("UQ_OptionGroups_Code");
            group.ToTable(table =>
            {
                table.HasCheckConstraint("CK_OptionGroups_Control", "[Control] IN ('swatch','segmented','toggle')");
                table.HasCheckConstraint("CK_OptionGroups_Part", "[Part] IN ('paint','wheels','light')");

                // ISJSON alone would also accept an object and an empty list.
                table.HasCheckConstraint("CK_OptionGroups_ShownIn", """ISJSON([ShownIn]) = 1 AND [ShownIn] LIKE '[[]"%"]'""");
            });
        });

        modelBuilder.Entity<Option>(option =>
        {
            option.HasAlternateKey(x => new { x.Id, x.OptionGroupId }).HasName("UQ_Options_Id_Group"); // others point at "option in its group"
            option.Property(x => x.Code).HasMaxLength(40).IsUnicode(false);
            option.Property(x => x.Label).HasMaxLength(60);
            option.Property(x => x.SwatchHex).HasMaxLength(7).IsFixedLength().IsUnicode(false);
            option.HasIndex(x => x.Code).IsUnique().HasDatabaseName("UQ_Options_Code");
            option.HasOne(x => x.Group).WithMany().HasForeignKey(x => x.OptionGroupId)
                .OnDelete(DeleteBehavior.Restrict).HasConstraintName("FK_Options_OptionGroups");
            option.ToTable(table => table.HasCheckConstraint("CK_Options_SwatchHex", $"[SwatchHex] LIKE {Hex}"));
        });

        modelBuilder.Entity<OptionEffect>(effect =>
        {
            effect.Property(x => x.TargetKind).HasMaxLength(10).IsUnicode(false);
            effect.Property(x => x.TargetName).HasMaxLength(60).IsUnicode(false);
            effect.Property(x => x.Action).HasMaxLength(12).IsUnicode(false);
            effect.Property(x => x.Property).HasMaxLength(24).IsUnicode(false);
            effect.Property(x => x.ColorHex).HasMaxLength(7).IsFixedLength().IsUnicode(false);
            effect.Property(x => x.NumberValue).HasPrecision(9, 4);
            effect.Property(x => x.AssetPath).HasMaxLength(160).IsUnicode(false);
            effect.Property(x => x.SortOrder).HasDefaultValue((byte)0);
            effect.HasIndex(x => new { x.OptionId, x.TargetKind, x.TargetName, x.Action, x.Property })
                .IsUnique().HasFilter(null).HasDatabaseName("UQ_OptionEffects"); // EF Core would skip rows without a property
            effect.HasOne<Option>().WithMany(x => x.Effects).HasForeignKey(x => x.OptionId).HasConstraintName("FK_OptionEffects_Options");
            effect.ToTable(table =>
            {
                table.HasCheckConstraint("CK_OptionEffects_TargetKind", "[TargetKind] IN ('material','node','light','wall','slot')");
                table.HasCheckConstraint("CK_OptionEffects_ColorHex", $"[ColorHex] LIKE {Hex}");

                // A check refuses only what is false, and a comparison with an empty number is neither true nor false.
                // So every line says which values have to be there.
                table.HasCheckConstraint("CK_OptionEffects_Value", """
                    ([Action] = 'color' AND [ColorHex] IS NOT NULL AND [Property] IS NULL AND [NumberValue] IS NULL AND [AssetPath] IS NULL)
                    OR ([Action] = 'texture' AND [AssetPath] IS NOT NULL AND [Property] IS NULL AND [ColorHex] IS NULL AND [NumberValue] IS NULL)
                    OR ([Action] = 'model-swap' AND [AssetPath] IS NOT NULL AND [Property] IS NULL AND [ColorHex] IS NULL AND [NumberValue] IS NULL)
                    OR ([Action] = 'visibility' AND [NumberValue] IS NOT NULL AND [NumberValue] IN (0,1) AND [Property] IS NULL AND [ColorHex] IS NULL AND [AssetPath] IS NULL)
                    OR ([Action] = 'intensity' AND [NumberValue] IS NOT NULL AND [NumberValue] >= 0 AND [Property] IS NULL AND [ColorHex] IS NULL AND [AssetPath] IS NULL)
                    OR ([Action] = 'number' AND [NumberValue] IS NOT NULL AND [Property] IS NOT NULL AND [ColorHex] IS NULL AND [AssetPath] IS NULL)
                    """);
            });
        });

        modelBuilder.Entity<CarOption>(offer =>
        {
            offer.HasKey(x => new { x.CarId, x.OptionId });
            offer.HasAlternateKey(x => new { x.CarId, x.OptionId, x.OptionGroupId }).HasName("UQ_CarOptions_Group");
            offer.Property(x => x.Price).HasPrecision(10, 2);
            offer.Property(x => x.IsDefault).HasDefaultValue(false);
            offer.HasIndex(x => new { x.CarId, x.OptionGroupId })
                .IsUnique().HasFilter("[IsDefault] = 1").HasDatabaseName("UX_CarOptions_OneDefault");
            offer.HasOne<Car>().WithMany(x => x.Options).HasForeignKey(x => x.CarId).HasConstraintName("FK_CarOptions_Cars");
            offer.HasOne(x => x.Option).WithMany()
                .HasForeignKey(x => new { x.OptionId, x.OptionGroupId }).HasPrincipalKey(x => new { x.Id, x.OptionGroupId })
                .OnDelete(DeleteBehavior.Restrict).HasConstraintName("FK_CarOptions_Options");
            offer.ToTable(table => table.HasCheckConstraint("CK_CarOptions_Price", "[Price] >= 0"));
        });

        modelBuilder.Entity<AssetCredit>(credit =>
        {
            credit.Property(x => x.Title).HasMaxLength(120);
            credit.Property(x => x.AuthorName).HasMaxLength(80);
            credit.Property(x => x.SourceUrl).HasMaxLength(300);
            credit.Property(x => x.LicenceCode).HasMaxLength(20).IsUnicode(false);
            credit.Property(x => x.LicenceUrl).HasMaxLength(300);
            credit.Property(x => x.ChangesMade).HasMaxLength(300);
            credit.HasOne(x => x.Car).WithMany().HasForeignKey(x => x.CarId).HasConstraintName("FK_AssetCredits_Cars");
            credit.ToTable(table => table.HasCheckConstraint(
                "CK_AssetCredits_Licence", "[LicenceCode] IN ('CC-BY-4.0','CC0-1.0','OFL-1.1','MIT')"));
        });

        modelBuilder.Entity<Build>(build =>
        {
            build.HasKey(x => x.Id).IsClustered(false); // ids from the browser come in no order, so the rows lie in the order of their time
            build.HasAlternateKey(x => new { x.Id, x.CarId }).HasName("UQ_Builds_Id_Car"); // others point at "build of this car"
            build.Property(x => x.Id).ValueGeneratedNever();
            build.Property(x => x.ShareCode).HasMaxLength(8).IsFixedLength().IsUnicode(false).UseCollation("Latin1_General_100_BIN2");
            build.Property(x => x.CameraCode).HasMaxLength(20).IsUnicode(false);
            build.Property(x => x.TotalPrice).HasPrecision(12, 2);
            build.Property(x => x.CreatedAtUtc).HasPrecision(0).HasDefaultValueSql("SYSUTCDATETIME()")
                .HasConversion(time => time, time => DateTime.SpecifyKind(time, DateTimeKind.Utc)); // or the browser takes it for local time
            build.HasIndex(x => x.ShareCode).IsUnique().HasDatabaseName("UQ_Builds_ShareCode");
            build.HasIndex(x => x.CreatedAtUtc).IsClustered().HasDatabaseName("CX_Builds_CreatedAtUtc");
            build.HasOne(x => x.Car).WithMany().HasForeignKey(x => x.CarId)
                .OnDelete(DeleteBehavior.Restrict).HasConstraintName("FK_Builds_Cars");
            build.HasOne<CameraPreset>().WithMany().HasForeignKey(x => new { x.CarId, x.CameraCode })
                .OnDelete(DeleteBehavior.Restrict).HasConstraintName("FK_Builds_CameraPresets");
        });

        modelBuilder.Entity<BuildOption>(choice =>
        {
            choice.HasKey(x => new { x.BuildId, x.OptionGroupId }); // one choice per group
            choice.Property(x => x.PriceAtSave).HasPrecision(10, 2);
            choice.HasOne<Build>().WithMany(x => x.Options)
                .HasForeignKey(x => new { x.BuildId, x.CarId }).HasPrincipalKey(x => new { x.Id, x.CarId })
                .OnDelete(DeleteBehavior.Cascade).HasConstraintName("FK_BuildOptions_Builds");
            choice.HasOne(x => x.Offer).WithMany()
                .HasForeignKey(x => new { x.CarId, x.OptionId, x.OptionGroupId }).HasPrincipalKey(x => new { x.CarId, x.OptionId, x.OptionGroupId })
                .OnDelete(DeleteBehavior.Restrict).HasConstraintName("FK_BuildOptions_CarOptions");
        });
    }
}
