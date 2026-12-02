using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace FieldService.Backend.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class AssignmentNumber : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<int>(
                name: "AssignmentNumber",
                table: "Events",
                type: "int",
                nullable: false,
                defaultValue: 0);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "AssignmentNumber",
                table: "Events");
        }
    }
}
