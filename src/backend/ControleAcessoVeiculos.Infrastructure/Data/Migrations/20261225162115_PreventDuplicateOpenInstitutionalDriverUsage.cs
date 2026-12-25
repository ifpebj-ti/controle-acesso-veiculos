using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace ControleAcessoVeiculos.Infrastructure.Data.Migrations
{
    /// <inheritdoc />
    public partial class PreventDuplicateOpenInstitutionalDriverUsage : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            // Existing records are never changed. The lock keeps new departures out between
            // the check and the index creation.
            migrationBuilder.Sql(
                """
                DO $$
                BEGIN
                    LOCK TABLE dbo.usos_veiculos_institucionais IN SHARE MODE;

                    IF EXISTS (
                        SELECT 1
                        FROM dbo.usos_veiculos_institucionais
                        WHERE status IN ('EmUso', 'PendenteRetorno')
                        GROUP BY motorista_id
                        HAVING count(*) > 1
                    ) THEN
                        RAISE EXCEPTION 'A migração PreventDuplicateOpenInstitutionalDriverUsage foi interrompida: há motorista com mais de um uso institucional aberto. Nenhum registro foi alterado. Registre os retornos pendentes e aplique novamente.';
                    END IF;
                END $$;
                """);

            migrationBuilder.CreateIndex(
                name: "ux_usos_institucionais_motorista_aberto",
                schema: "dbo",
                table: "usos_veiculos_institucionais",
                column: "motorista_id",
                unique: true,
                filter: "status IN ('EmUso', 'PendenteRetorno')");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropIndex(
                name: "ux_usos_institucionais_motorista_aberto",
                schema: "dbo",
                table: "usos_veiculos_institucionais");
        }
    }
}
