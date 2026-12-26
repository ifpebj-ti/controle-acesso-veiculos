using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace ControleAcessoVeiculos.Infrastructure.Data.Migrations
{
    /// <inheritdoc />
    public partial class AllowRetypingRefusedPaperLine : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropIndex(
                name: "IX_reconciliacoes_contingencia_incidente_id_numero_linha",
                schema: "dbo",
                table: "reconciliacoes_contingencia");

            migrationBuilder.CreateIndex(
                name: "IX_reconciliacoes_contingencia_incidente_id_numero_linha",
                schema: "dbo",
                table: "reconciliacoes_contingencia",
                columns: new[] { "incidente_id", "numero_linha" },
                unique: true,
                filter: "status <> 'Recusada'");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            // The old index cannot hold a refused line and the one typed again with its number.
            migrationBuilder.Sql(
                """
                DO $$
                BEGIN
                    LOCK TABLE dbo.reconciliacoes_contingencia IN SHARE MODE;

                    IF EXISTS (
                        SELECT 1
                        FROM dbo.reconciliacoes_contingencia
                        GROUP BY incidente_id, numero_linha
                        HAVING count(*) > 1
                    ) THEN
                        RAISE EXCEPTION USING
                            ERRCODE = '23505',
                            MESSAGE = 'Há linhas de papel digitadas de novo depois da recusa.',
                            HINT = 'Mantenha este índice. A versão anterior da aplicação funciona com ele.';
                    END IF;
                END $$;
                """);

            migrationBuilder.DropIndex(
                name: "IX_reconciliacoes_contingencia_incidente_id_numero_linha",
                schema: "dbo",
                table: "reconciliacoes_contingencia");

            migrationBuilder.CreateIndex(
                name: "IX_reconciliacoes_contingencia_incidente_id_numero_linha",
                schema: "dbo",
                table: "reconciliacoes_contingencia",
                columns: new[] { "incidente_id", "numero_linha" },
                unique: true);
        }
    }
}
