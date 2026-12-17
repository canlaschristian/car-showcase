using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Showroom.Api.Data.Migrations
{
    /// <inheritdoc />
    public partial class AddCatalogue : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "Cars",
                columns: table => new
                {
                    Id = table.Column<int>(type: "int", nullable: false)
                        .Annotation("SqlServer:Identity", "1, 1"),
                    Slug = table.Column<string>(type: "varchar(60)", unicode: false, maxLength: 60, nullable: false),
                    Make = table.Column<string>(type: "nvarchar(40)", maxLength: 40, nullable: false),
                    Model = table.Column<string>(type: "nvarchar(60)", maxLength: 60, nullable: false),
                    Variant = table.Column<string>(type: "nvarchar(60)", maxLength: 60, nullable: true),
                    ModelYear = table.Column<short>(type: "smallint", nullable: false),
                    WallText = table.Column<string>(type: "nvarchar(16)", maxLength: 16, nullable: false),
                    Blurb = table.Column<string>(type: "nvarchar(280)", maxLength: 280, nullable: false),
                    BasePrice = table.Column<decimal>(type: "decimal(12,2)", precision: 12, scale: 2, nullable: false),
                    BayId = table.Column<int>(type: "int", nullable: true),
                    AssetFolder = table.Column<string>(type: "varchar(80)", unicode: false, maxLength: 80, nullable: false),
                    IsPublished = table.Column<bool>(type: "bit", nullable: false, defaultValue: false)
                        .Annotation("Relational:DefaultConstraintName", "DF_Cars_IsPublished"),
                    RowVersion = table.Column<byte[]>(type: "rowversion", rowVersion: true, nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_Cars", x => x.Id);
                    table.CheckConstraint("CK_Cars_BasePrice", "[BasePrice] >= 0");
                    table.ForeignKey(
                        name: "FK_Cars_Bays",
                        column: x => x.BayId,
                        principalTable: "Bays",
                        principalColumn: "Id");
                });

            migrationBuilder.CreateTable(
                name: "OptionGroups",
                columns: table => new
                {
                    Id = table.Column<int>(type: "int", nullable: false)
                        .Annotation("SqlServer:Identity", "1, 1"),
                    Code = table.Column<string>(type: "varchar(30)", unicode: false, maxLength: 30, nullable: false),
                    Label = table.Column<string>(type: "nvarchar(40)", maxLength: 40, nullable: false),
                    Control = table.Column<string>(type: "varchar(12)", unicode: false, maxLength: 12, nullable: false),
                    SortOrder = table.Column<byte>(type: "tinyint", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_OptionGroups", x => x.Id);
                    table.CheckConstraint("CK_OptionGroups_Control", "[Control] IN ('swatch','segmented','toggle')");
                });

            migrationBuilder.CreateTable(
                name: "AssetCredits",
                columns: table => new
                {
                    Id = table.Column<int>(type: "int", nullable: false)
                        .Annotation("SqlServer:Identity", "1, 1"),
                    CarId = table.Column<int>(type: "int", nullable: true),
                    Title = table.Column<string>(type: "nvarchar(120)", maxLength: 120, nullable: false),
                    AuthorName = table.Column<string>(type: "nvarchar(80)", maxLength: 80, nullable: false),
                    SourceUrl = table.Column<string>(type: "nvarchar(300)", maxLength: 300, nullable: false),
                    LicenceCode = table.Column<string>(type: "varchar(20)", unicode: false, maxLength: 20, nullable: false),
                    LicenceUrl = table.Column<string>(type: "nvarchar(300)", maxLength: 300, nullable: false),
                    ChangesMade = table.Column<string>(type: "nvarchar(300)", maxLength: 300, nullable: false),
                    RetrievedOn = table.Column<DateOnly>(type: "date", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_AssetCredits", x => x.Id);
                    table.CheckConstraint("CK_AssetCredits_Licence", "[LicenceCode] IN ('CC-BY-4.0','CC0-1.0','OFL-1.1','MIT')");
                    table.ForeignKey(
                        name: "FK_AssetCredits_Cars",
                        column: x => x.CarId,
                        principalTable: "Cars",
                        principalColumn: "Id");
                });

            migrationBuilder.CreateTable(
                name: "CameraPresets",
                columns: table => new
                {
                    CarId = table.Column<int>(type: "int", nullable: false),
                    Code = table.Column<string>(type: "varchar(20)", unicode: false, maxLength: 20, nullable: false),
                    Label = table.Column<string>(type: "nvarchar(30)", maxLength: 30, nullable: false),
                    AzimuthDeg = table.Column<decimal>(type: "decimal(6,2)", precision: 6, scale: 2, nullable: false),
                    ElevationDeg = table.Column<decimal>(type: "decimal(5,2)", precision: 5, scale: 2, nullable: false),
                    DistanceM = table.Column<decimal>(type: "decimal(5,2)", precision: 5, scale: 2, nullable: false),
                    TargetHeightM = table.Column<decimal>(type: "decimal(4,2)", precision: 4, scale: 2, nullable: false),
                    FovDeg = table.Column<decimal>(type: "decimal(4,1)", precision: 4, scale: 1, nullable: false),
                    SortOrder = table.Column<byte>(type: "tinyint", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_CameraPresets", x => new { x.CarId, x.Code });
                    table.CheckConstraint("CK_CameraPresets_Range", "[ElevationDeg] BETWEEN 0 AND 89 AND [DistanceM] BETWEEN 1 AND 15 AND [FovDeg] BETWEEN 15 AND 75");
                    table.ForeignKey(
                        name: "FK_CameraPresets_Cars",
                        column: x => x.CarId,
                        principalTable: "Cars",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateTable(
                name: "CarSpecs",
                columns: table => new
                {
                    CarId = table.Column<int>(type: "int", nullable: false),
                    SpecKey = table.Column<string>(type: "varchar(30)", unicode: false, maxLength: 30, nullable: false),
                    Label = table.Column<string>(type: "nvarchar(40)", maxLength: 40, nullable: false),
                    NumberValue = table.Column<decimal>(type: "decimal(9,2)", precision: 9, scale: 2, nullable: true),
                    TextValue = table.Column<string>(type: "nvarchar(80)", maxLength: 80, nullable: true),
                    Unit = table.Column<string>(type: "nvarchar(12)", maxLength: 12, nullable: true),
                    SortOrder = table.Column<byte>(type: "tinyint", nullable: false),
                    IsHeadline = table.Column<bool>(type: "bit", nullable: false, defaultValue: false)
                        .Annotation("Relational:DefaultConstraintName", "DF_CarSpecs_IsHeadline"),
                    SourceUrl = table.Column<string>(type: "nvarchar(300)", maxLength: 300, nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_CarSpecs", x => new { x.CarId, x.SpecKey });
                    table.CheckConstraint("CK_CarSpecs_OneValue", "([NumberValue] IS NULL AND [TextValue] IS NOT NULL) OR ([NumberValue] IS NOT NULL AND [TextValue] IS NULL)");
                    table.ForeignKey(
                        name: "FK_CarSpecs_Cars",
                        column: x => x.CarId,
                        principalTable: "Cars",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateTable(
                name: "Options",
                columns: table => new
                {
                    Id = table.Column<int>(type: "int", nullable: false)
                        .Annotation("SqlServer:Identity", "1, 1"),
                    OptionGroupId = table.Column<int>(type: "int", nullable: false),
                    Code = table.Column<string>(type: "varchar(40)", unicode: false, maxLength: 40, nullable: false),
                    Label = table.Column<string>(type: "nvarchar(60)", maxLength: 60, nullable: false),
                    SwatchHex = table.Column<string>(type: "char(7)", unicode: false, fixedLength: true, maxLength: 7, nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_Options", x => x.Id);
                    table.UniqueConstraint("UQ_Options_Id_Group", x => new { x.Id, x.OptionGroupId });
                    table.CheckConstraint("CK_Options_SwatchHex", "[SwatchHex] LIKE '#[0-9A-Fa-f][0-9A-Fa-f][0-9A-Fa-f][0-9A-Fa-f][0-9A-Fa-f][0-9A-Fa-f]'");
                    table.ForeignKey(
                        name: "FK_Options_OptionGroups",
                        column: x => x.OptionGroupId,
                        principalTable: "OptionGroups",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "CarOptions",
                columns: table => new
                {
                    CarId = table.Column<int>(type: "int", nullable: false),
                    OptionId = table.Column<int>(type: "int", nullable: false),
                    OptionGroupId = table.Column<int>(type: "int", nullable: false),
                    Price = table.Column<decimal>(type: "decimal(10,2)", precision: 10, scale: 2, nullable: false),
                    IsDefault = table.Column<bool>(type: "bit", nullable: false, defaultValue: false)
                        .Annotation("Relational:DefaultConstraintName", "DF_CarOptions_IsDefault"),
                    SortOrder = table.Column<byte>(type: "tinyint", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_CarOptions", x => new { x.CarId, x.OptionId });
                    table.UniqueConstraint("UQ_CarOptions_Group", x => new { x.CarId, x.OptionId, x.OptionGroupId });
                    table.CheckConstraint("CK_CarOptions_Price", "[Price] >= 0");
                    table.ForeignKey(
                        name: "FK_CarOptions_Cars",
                        column: x => x.CarId,
                        principalTable: "Cars",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                    table.ForeignKey(
                        name: "FK_CarOptions_Options",
                        columns: x => new { x.OptionId, x.OptionGroupId },
                        principalTable: "Options",
                        principalColumns: new[] { "Id", "OptionGroupId" },
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "OptionEffects",
                columns: table => new
                {
                    Id = table.Column<int>(type: "int", nullable: false)
                        .Annotation("SqlServer:Identity", "1, 1"),
                    OptionId = table.Column<int>(type: "int", nullable: false),
                    TargetKind = table.Column<string>(type: "varchar(10)", unicode: false, maxLength: 10, nullable: false),
                    TargetName = table.Column<string>(type: "varchar(60)", unicode: false, maxLength: 60, nullable: false),
                    Action = table.Column<string>(type: "varchar(12)", unicode: false, maxLength: 12, nullable: false),
                    Property = table.Column<string>(type: "varchar(24)", unicode: false, maxLength: 24, nullable: true),
                    ColorHex = table.Column<string>(type: "char(7)", unicode: false, fixedLength: true, maxLength: 7, nullable: true),
                    NumberValue = table.Column<decimal>(type: "decimal(9,4)", precision: 9, scale: 4, nullable: true),
                    AssetPath = table.Column<string>(type: "varchar(160)", unicode: false, maxLength: 160, nullable: true),
                    SortOrder = table.Column<byte>(type: "tinyint", nullable: false, defaultValue: (byte)0)
                        .Annotation("Relational:DefaultConstraintName", "DF_OptionEffects_SortOrder")
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_OptionEffects", x => x.Id);
                    table.CheckConstraint("CK_OptionEffects_ColorHex", "[ColorHex] LIKE '#[0-9A-Fa-f][0-9A-Fa-f][0-9A-Fa-f][0-9A-Fa-f][0-9A-Fa-f][0-9A-Fa-f]'");
                    table.CheckConstraint("CK_OptionEffects_TargetKind", "[TargetKind] IN ('material','node','light','wall','slot')");
                    table.CheckConstraint("CK_OptionEffects_Value", "([Action] = 'color' AND [ColorHex] IS NOT NULL AND [Property] IS NULL AND [NumberValue] IS NULL AND [AssetPath] IS NULL)\nOR ([Action] = 'texture' AND [AssetPath] IS NOT NULL AND [Property] IS NULL AND [ColorHex] IS NULL AND [NumberValue] IS NULL)\nOR ([Action] = 'model-swap' AND [AssetPath] IS NOT NULL AND [Property] IS NULL AND [ColorHex] IS NULL AND [NumberValue] IS NULL)\nOR ([Action] = 'visibility' AND [NumberValue] IS NOT NULL AND [NumberValue] IN (0,1) AND [Property] IS NULL AND [ColorHex] IS NULL AND [AssetPath] IS NULL)\nOR ([Action] = 'intensity' AND [NumberValue] IS NOT NULL AND [NumberValue] >= 0 AND [Property] IS NULL AND [ColorHex] IS NULL AND [AssetPath] IS NULL)\nOR ([Action] = 'number' AND [NumberValue] IS NOT NULL AND [Property] IS NOT NULL AND [ColorHex] IS NULL AND [AssetPath] IS NULL)");
                    table.ForeignKey(
                        name: "FK_OptionEffects_Options",
                        column: x => x.OptionId,
                        principalTable: "Options",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateIndex(
                name: "IX_AssetCredits_CarId",
                table: "AssetCredits",
                column: "CarId");

            migrationBuilder.CreateIndex(
                name: "IX_CarOptions_OptionId_OptionGroupId",
                table: "CarOptions",
                columns: new[] { "OptionId", "OptionGroupId" });

            migrationBuilder.CreateIndex(
                name: "UX_CarOptions_OneDefault",
                table: "CarOptions",
                columns: new[] { "CarId", "OptionGroupId" },
                unique: true,
                filter: "[IsDefault] = 1");

            migrationBuilder.CreateIndex(
                name: "UQ_Cars_Slug",
                table: "Cars",
                column: "Slug",
                unique: true);

            migrationBuilder.CreateIndex(
                name: "UX_Cars_BayId",
                table: "Cars",
                column: "BayId",
                unique: true,
                filter: "[BayId] IS NOT NULL");

            migrationBuilder.CreateIndex(
                name: "UQ_OptionEffects",
                table: "OptionEffects",
                columns: new[] { "OptionId", "TargetKind", "TargetName", "Action", "Property" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "UQ_OptionGroups_Code",
                table: "OptionGroups",
                column: "Code",
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_Options_OptionGroupId",
                table: "Options",
                column: "OptionGroupId");

            migrationBuilder.CreateIndex(
                name: "UQ_Options_Code",
                table: "Options",
                column: "Code",
                unique: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "AssetCredits");

            migrationBuilder.DropTable(
                name: "CameraPresets");

            migrationBuilder.DropTable(
                name: "CarOptions");

            migrationBuilder.DropTable(
                name: "CarSpecs");

            migrationBuilder.DropTable(
                name: "OptionEffects");

            migrationBuilder.DropTable(
                name: "Cars");

            migrationBuilder.DropTable(
                name: "Options");

            migrationBuilder.DropTable(
                name: "OptionGroups");
        }
    }
}
