using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Showroom.Api.Data.Migrations
{
    /// <inheritdoc />
    public partial class AddShortLabels : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<string>(
                name: "ShortLabel",
                table: "OptionGroups",
                type: "nvarchar(20)",
                maxLength: 20,
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "ShortLabel",
                table: "CameraPresets",
                type: "nvarchar(10)",
                maxLength: 10,
                nullable: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "ShortLabel",
                table: "OptionGroups");

            migrationBuilder.DropColumn(
                name: "ShortLabel",
                table: "CameraPresets");
        }
    }
}
