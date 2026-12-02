using System;
using Microsoft.EntityFrameworkCore.Migrations;
using Npgsql.EntityFrameworkCore.PostgreSQL.Metadata;

#nullable disable

namespace Tdv2.Mide.Migrations
{
    /// <inheritdoc />
    public partial class InitialMide : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.Sql("""
                DO $$ BEGIN
                    IF to_regclass('public.tdv2_sessions') IS NOT NULL OR to_regclass('public.cd_surveys') IS NOT NULL
                        OR to_regclass('public.nexo_aplicacion') IS NOT NULL THEN
                        RAISE EXCEPTION 'La base de MIDE debe ser independiente de los demás sitios y publicaciones.';
                    END IF;
                END $$;
                """);
            migrationBuilder.CreateTable(
                name: "mide_bitacora",
                columns: table => new
                {
                    Id = table.Column<long>(type: "bigint", nullable: false)
                        .Annotation("Npgsql:ValueGenerationStrategy", NpgsqlValueGenerationStrategy.IdentityByDefaultColumn),
                    Version = table.Column<long>(type: "bigint", nullable: false),
                    At = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    ActorId = table.Column<long>(type: "bigint", nullable: false),
                    MicrosoftTenant = table.Column<Guid>(type: "uuid", nullable: false),
                    MicrosoftObject = table.Column<Guid>(type: "uuid", nullable: false),
                    Actor = table.Column<string>(type: "text", nullable: false),
                    Detail = table.Column<string>(type: "text", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_mide_bitacora", x => x.Id);
                });

            migrationBuilder.CreateTable(
                name: "mide_edicion",
                columns: table => new
                {
                    Id = table.Column<int>(type: "integer", nullable: false)
                        .Annotation("Npgsql:ValueGenerationStrategy", NpgsqlValueGenerationStrategy.IdentityByDefaultColumn),
                    Version = table.Column<long>(type: "bigint", nullable: false),
                    Catalog = table.Column<string>(type: "jsonb", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_mide_edicion", x => x.Id);
                });

            migrationBuilder.InsertData(
                table: "mide_edicion",
                columns: new[] { "Id", "Catalog", "Version" },
                values: new object[] { 1, null, 0L });

            migrationBuilder.CreateIndex(
                name: "IX_mide_bitacora_Version",
                table: "mide_bitacora",
                column: "Version",
                unique: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "mide_bitacora");

            migrationBuilder.DropTable(
                name: "mide_edicion");
        }
    }
}
