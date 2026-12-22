using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Showroom.Api.Data.Migrations
{
    /// <inheritdoc />
    public partial class AddBuilds : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "Builds",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    ShareCode = table.Column<string>(type: "char(8)", unicode: false, fixedLength: true, maxLength: 8, nullable: false, collation: "Latin1_General_100_BIN2"),
                    CarId = table.Column<int>(type: "int", nullable: false),
                    CameraCode = table.Column<string>(type: "varchar(20)", unicode: false, maxLength: 20, nullable: false),
                    TotalPrice = table.Column<decimal>(type: "decimal(12,2)", precision: 12, scale: 2, nullable: false),
                    CreatedAtUtc = table.Column<DateTime>(type: "datetime2(0)", precision: 0, nullable: false, defaultValueSql: "SYSUTCDATETIME()")
                        .Annotation("Relational:DefaultConstraintName", "DF_Builds_CreatedAtUtc")
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_Builds", x => x.Id)
                        .Annotation("SqlServer:Clustered", false);
                    table.UniqueConstraint("UQ_Builds_Id_Car", x => new { x.Id, x.CarId });
                    table.ForeignKey(
                        name: "FK_Builds_CameraPresets",
                        columns: x => new { x.CarId, x.CameraCode },
                        principalTable: "CameraPresets",
                        principalColumns: new[] { "CarId", "Code" },
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_Builds_Cars",
                        column: x => x.CarId,
                        principalTable: "Cars",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "BuildOptions",
                columns: table => new
                {
                    BuildId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    OptionGroupId = table.Column<int>(type: "int", nullable: false),
                    OptionId = table.Column<int>(type: "int", nullable: false),
                    CarId = table.Column<int>(type: "int", nullable: false),
                    PriceAtSave = table.Column<decimal>(type: "decimal(10,2)", precision: 10, scale: 2, nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_BuildOptions", x => new { x.BuildId, x.OptionGroupId });
                    table.ForeignKey(
                        name: "FK_BuildOptions_Builds",
                        columns: x => new { x.BuildId, x.CarId },
                        principalTable: "Builds",
                        principalColumns: new[] { "Id", "CarId" },
                        onDelete: ReferentialAction.Cascade);
                    table.ForeignKey(
                        name: "FK_BuildOptions_CarOptions",
                        columns: x => new { x.CarId, x.OptionId, x.OptionGroupId },
                        principalTable: "CarOptions",
                        principalColumns: new[] { "CarId", "OptionId", "OptionGroupId" },
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateIndex(
                name: "IX_BuildOptions_BuildId_CarId",
                table: "BuildOptions",
                columns: new[] { "BuildId", "CarId" });

            migrationBuilder.CreateIndex(
                name: "IX_BuildOptions_CarId_OptionId_OptionGroupId",
                table: "BuildOptions",
                columns: new[] { "CarId", "OptionId", "OptionGroupId" });

            migrationBuilder.CreateIndex(
                name: "CX_Builds_CreatedAtUtc",
                table: "Builds",
                column: "CreatedAtUtc")
                .Annotation("SqlServer:Clustered", true);

            migrationBuilder.CreateIndex(
                name: "IX_Builds_CarId_CameraCode",
                table: "Builds",
                columns: new[] { "CarId", "CameraCode" });

            migrationBuilder.CreateIndex(
                name: "UQ_Builds_ShareCode",
                table: "Builds",
                column: "ShareCode",
                unique: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "BuildOptions");

            migrationBuilder.DropTable(
                name: "Builds");
        }
    }
}
