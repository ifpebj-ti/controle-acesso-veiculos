using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace ControleAcessoVeiculos.Infrastructure.Data.Migrations
{
    /// <inheritdoc />
    public partial class AllowReturnBelowDisputedDeparture : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropCheckConstraint(
                name: "ck_usos_veiculos_institucionais_quilometragem",
                schema: "dbo",
                table: "usos_veiculos_institucionais");

            migrationBuilder.DropCheckConstraint(
                name: "ck_correcao_quilometragem_valores",
                schema: "dbo",
                table: "solicitacoes_correcao_quilometragem");

            migrationBuilder.AddCheckConstraint(
                name: "ck_usos_veiculos_institucionais_quilometragem",
                schema: "dbo",
                table: "usos_veiculos_institucionais",
                sql: "quilometragem_saida >= 0 AND (quilometragem_entrada IS NULL OR quilometragem_entrada >= 0)");

            migrationBuilder.AddCheckConstraint(
                name: "ck_correcao_quilometragem_valores",
                schema: "dbo",
                table: "solicitacoes_correcao_quilometragem",
                sql: "original_saida >= 0 AND proposto_saida >= 0 AND (original_retorno IS NULL) = (proposto_retorno IS NULL) AND (original_retorno IS NULL OR original_retorno >= 0) AND (proposto_retorno IS NULL OR proposto_retorno >= proposto_saida) AND (original_saida <> proposto_saida OR original_retorno IS DISTINCT FROM proposto_retorno)");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            // The previous constraints cannot hold these rows. Stop instead of changing them.
            migrationBuilder.Sql(
                """
                DO $$
                BEGIN
                    LOCK TABLE dbo.usos_veiculos_institucionais, dbo.solicitacoes_correcao_quilometragem
                        IN SHARE ROW EXCLUSIVE MODE;

                    IF EXISTS (
                        SELECT 1
                        FROM dbo.usos_veiculos_institucionais
                        WHERE quilometragem_entrada < quilometragem_saida
                    ) OR EXISTS (
                        SELECT 1
                        FROM dbo.solicitacoes_correcao_quilometragem
                        WHERE original_retorno < original_saida
                    ) THEN
                        RAISE EXCEPTION 'A reversão de AllowReturnBelowDisputedDeparture foi interrompida: há viagem ou pedido de correção com retorno menor que a saída. Nenhum registro foi alterado. Mantenha esta versão do banco ou siga um plano de recuperação aprovado.';
                    END IF;
                END $$;
                """);

            migrationBuilder.DropCheckConstraint(
                name: "ck_usos_veiculos_institucionais_quilometragem",
                schema: "dbo",
                table: "usos_veiculos_institucionais");

            migrationBuilder.DropCheckConstraint(
                name: "ck_correcao_quilometragem_valores",
                schema: "dbo",
                table: "solicitacoes_correcao_quilometragem");

            migrationBuilder.AddCheckConstraint(
                name: "ck_usos_veiculos_institucionais_quilometragem",
                schema: "dbo",
                table: "usos_veiculos_institucionais",
                sql: "quilometragem_saida >= 0 AND (quilometragem_entrada IS NULL OR quilometragem_entrada >= quilometragem_saida)");

            migrationBuilder.AddCheckConstraint(
                name: "ck_correcao_quilometragem_valores",
                schema: "dbo",
                table: "solicitacoes_correcao_quilometragem",
                sql: "original_saida >= 0 AND proposto_saida >= 0 AND (original_retorno IS NULL) = (proposto_retorno IS NULL) AND (original_retorno IS NULL OR original_retorno >= original_saida) AND (proposto_retorno IS NULL OR proposto_retorno >= proposto_saida) AND (original_saida <> proposto_saida OR original_retorno IS DISTINCT FROM proposto_retorno)");
        }
    }
}
