using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace ControleAcessoVeiculos.Infrastructure.Data.Migrations
{
    /// <inheritdoc />
    public partial class AddAccessExitDeadline : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<DateTime>(
                name: "prazo_saida",
                schema: "dbo",
                table: "registros_acesso",
                type: "timestamp with time zone",
                nullable: true);

            migrationBuilder.AddCheckConstraint(
                name: "ck_registros_acesso_prazo_saida",
                schema: "dbo",
                table: "registros_acesso",
                sql: "prazo_saida IS NULL OR prazo_saida > data_hora_entrada");

            // The motorcycle taxis already on campus keep the warning of ten minutes. A paper line never has one.
            migrationBuilder.Sql(
                """
                UPDATE dbo.registros_acesso AS access
                SET prazo_saida = date_trunc('milliseconds', access.data_hora_entrada) + interval '10 minutes'
                FROM dbo.categorias_acesso AS category
                WHERE category.id = access.categoria_acesso_id
                    AND category.nome = 'Mototáxi'
                    AND access.status = 'Aberto'
                    AND NOT EXISTS (
                        SELECT 1
                        FROM dbo.reconciliacoes_contingencia AS paper
                        WHERE paper.registro_acesso_id = access.id);
                """);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropCheckConstraint(
                name: "ck_registros_acesso_prazo_saida",
                schema: "dbo",
                table: "registros_acesso");

            migrationBuilder.DropColumn(
                name: "prazo_saida",
                schema: "dbo",
                table: "registros_acesso");
        }
    }
}
