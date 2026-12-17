using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Showroom.Api.Data.Migrations
{
    /// <inheritdoc />
    public partial class AddBays : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "Bays",
                columns: table => new
                {
                    Id = table.Column<int>(type: "int", nullable: false)
                        .Annotation("SqlServer:Identity", "1, 1"),
                    AnchorName = table.Column<string>(type: "varchar(40)", unicode: false, maxLength: 40, nullable: false),
                    Sequence = table.Column<byte>(type: "tinyint", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_Bays", x => x.Id);
                });

            migrationBuilder.CreateIndex(
                name: "UQ_Bays_AnchorName",
                table: "Bays",
                column: "AnchorName",
                unique: true);

            migrationBuilder.CreateIndex(
                name: "UQ_Bays_Sequence",
                table: "Bays",
                column: "Sequence",
                unique: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "Bays");
        }
    }
}
