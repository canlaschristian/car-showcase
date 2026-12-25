using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Showroom.Api.Data.Migrations
{
    /// <inheritdoc />
    public partial class AddPartsAndAxles : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropCheckConstraint(
                name: "CK_CameraPresets_Range",
                table: "CameraPresets");

            migrationBuilder.AddColumn<string>(
                name: "HiddenHint",
                table: "OptionGroups",
                type: "nvarchar(40)",
                maxLength: 40,
                nullable: true);

            // Online the groups are there already. They get a value here that the checks accept, and the seed files put the
            // right one in its place, in the same run of --migrate. The default goes again at once: it would hide that a
            // new group names no part or no view.
            migrationBuilder.AddColumn<string>(
                name: "Part",
                table: "OptionGroups",
                type: "varchar(10)",
                unicode: false,
                maxLength: 10,
                nullable: false,
                defaultValue: "paint");

            migrationBuilder.AddColumn<string>(
                name: "ShownIn",
                table: "OptionGroups",
                type: "varchar(200)",
                unicode: false,
                maxLength: 200,
                nullable: false,
                defaultValue: "[\"three-quarter\"]");

            migrationBuilder.AlterColumn<string>(
                name: "Part",
                table: "OptionGroups",
                type: "varchar(10)",
                unicode: false,
                maxLength: 10,
                nullable: false,
                oldClrType: typeof(string),
                oldType: "varchar(10)",
                oldUnicode: false,
                oldMaxLength: 10,
                oldDefaultValue: "paint");

            migrationBuilder.AlterColumn<string>(
                name: "ShownIn",
                table: "OptionGroups",
                type: "varchar(200)",
                unicode: false,
                maxLength: 200,
                nullable: false,
                oldClrType: typeof(string),
                oldType: "varchar(200)",
                oldUnicode: false,
                oldMaxLength: 200,
                oldDefaultValue: "[\"three-quarter\"]");

            migrationBuilder.AddColumn<decimal>(
                name: "AlongM",
                table: "CameraPresets",
                type: "decimal(4,2)",
                precision: 4,
                scale: 2,
                nullable: false,
                defaultValue: 0m)
                .Annotation("Relational:DefaultConstraintName", "DF_CameraPresets_AlongM");

            migrationBuilder.AddCheckConstraint(
                name: "CK_OptionGroups_Part",
                table: "OptionGroups",
                sql: "[Part] IN ('paint','wheels','light')");

            migrationBuilder.AddCheckConstraint(
                name: "CK_OptionGroups_ShownIn",
                table: "OptionGroups",
                sql: "ISJSON([ShownIn]) = 1 AND [ShownIn] LIKE '[[]\"%\"]'");

            migrationBuilder.AddCheckConstraint(
                name: "CK_CameraPresets_Range",
                table: "CameraPresets",
                sql: "[ElevationDeg] BETWEEN 0 AND 89 AND [DistanceM] BETWEEN 1 AND 15 AND [FovDeg] BETWEEN 15 AND 75 AND [AlongM] BETWEEN 0 AND 3");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropCheckConstraint(
                name: "CK_OptionGroups_Part",
                table: "OptionGroups");

            migrationBuilder.DropCheckConstraint(
                name: "CK_OptionGroups_ShownIn",
                table: "OptionGroups");

            migrationBuilder.DropCheckConstraint(
                name: "CK_CameraPresets_Range",
                table: "CameraPresets");

            migrationBuilder.DropColumn(
                name: "HiddenHint",
                table: "OptionGroups");

            migrationBuilder.DropColumn(
                name: "Part",
                table: "OptionGroups");

            migrationBuilder.DropColumn(
                name: "ShownIn",
                table: "OptionGroups");

            migrationBuilder.DropColumn(
                name: "AlongM",
                table: "CameraPresets")
                .Annotation("Relational:DefaultConstraintName", "DF_CameraPresets_AlongM");

            migrationBuilder.AddCheckConstraint(
                name: "CK_CameraPresets_Range",
                table: "CameraPresets",
                sql: "[ElevationDeg] BETWEEN 0 AND 89 AND [DistanceM] BETWEEN 1 AND 15 AND [FovDeg] BETWEEN 15 AND 75");
        }
    }
}
