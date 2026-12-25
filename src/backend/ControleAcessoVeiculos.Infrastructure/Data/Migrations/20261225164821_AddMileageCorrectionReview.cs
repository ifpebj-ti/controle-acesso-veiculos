using System;
using Microsoft.EntityFrameworkCore.Migrations;
using Npgsql.EntityFrameworkCore.PostgreSQL.Metadata;

#nullable disable

namespace ControleAcessoVeiculos.Infrastructure.Data.Migrations
{
    /// <inheritdoc />
    public partial class AddMileageCorrectionReview : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "solicitacoes_correcao_quilometragem",
                schema: "dbo",
                columns: table => new
                {
                    id = table.Column<int>(type: "integer", nullable: false)
                        .Annotation("Npgsql:ValueGenerationStrategy", NpgsqlValueGenerationStrategy.IdentityByDefaultColumn),
                    chave_requisicao = table.Column<Guid>(type: "uuid", nullable: false),
                    uso_veiculo_institucional_id = table.Column<int>(type: "integer", nullable: false),
                    solicitado_por_id = table.Column<int>(type: "integer", nullable: false),
                    original_saida = table.Column<int>(type: "integer", nullable: false),
                    original_retorno = table.Column<int>(type: "integer", nullable: true),
                    proposto_saida = table.Column<int>(type: "integer", nullable: false),
                    proposto_retorno = table.Column<int>(type: "integer", nullable: true),
                    justificativa = table.Column<string>(type: "character varying(500)", maxLength: 500, nullable: false),
                    solicitado_em_utc = table.Column<DateTime>(type: "timestamp with time zone", nullable: false),
                    status = table.Column<string>(type: "character varying(20)", maxLength: 20, nullable: false),
                    decidido_por_id = table.Column<int>(type: "integer", nullable: true),
                    decidido_em_utc = table.Column<DateTime>(type: "timestamp with time zone", nullable: true),
                    motivo_decisao = table.Column<string>(type: "character varying(500)", maxLength: 500, nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_solicitacoes_correcao_quilometragem", x => x.id);
                    table.CheckConstraint("ck_correcao_quilometragem_chave", "chave_requisicao <> '00000000-0000-0000-0000-000000000000'::uuid");
                    table.CheckConstraint("ck_correcao_quilometragem_estado", "(status = 'Pendente' AND decidido_por_id IS NULL AND decidido_em_utc IS NULL AND motivo_decisao IS NULL) OR (status IN ('Aprovada', 'Rejeitada', 'Cancelada') AND decidido_por_id IS NOT NULL AND decidido_em_utc IS NOT NULL AND decidido_em_utc >= solicitado_em_utc AND motivo_decisao IS NOT NULL AND ((status = 'Cancelada' AND decidido_por_id = solicitado_por_id) OR (status <> 'Cancelada' AND decidido_por_id <> solicitado_por_id)))");
                    table.CheckConstraint("ck_correcao_quilometragem_motivos", "length(btrim(justificativa)) BETWEEN 10 AND 500 AND (motivo_decisao IS NULL OR length(btrim(motivo_decisao)) BETWEEN 10 AND 500)");
                    table.CheckConstraint("ck_correcao_quilometragem_valores", "original_saida >= 0 AND proposto_saida >= 0 AND (original_retorno IS NULL) = (proposto_retorno IS NULL) AND (original_retorno IS NULL OR original_retorno >= original_saida) AND (proposto_retorno IS NULL OR proposto_retorno >= proposto_saida) AND (original_saida <> proposto_saida OR original_retorno IS DISTINCT FROM proposto_retorno)");
                    table.ForeignKey(
                        name: "fk_correcao_quilometragem_decisor",
                        column: x => x.decidido_por_id,
                        principalSchema: "dbo",
                        principalTable: "usuarios",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "fk_correcao_quilometragem_solicitante",
                        column: x => x.solicitado_por_id,
                        principalSchema: "dbo",
                        principalTable: "usuarios",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "fk_correcao_quilometragem_uso",
                        column: x => x.uso_veiculo_institucional_id,
                        principalSchema: "dbo",
                        principalTable: "usos_veiculos_institucionais",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateIndex(
                name: "ix_correcao_quilometragem_status_data",
                schema: "dbo",
                table: "solicitacoes_correcao_quilometragem",
                columns: new[] { "status", "solicitado_em_utc", "id" });

            migrationBuilder.CreateIndex(
                name: "IX_solicitacoes_correcao_quilometragem_decidido_por_id",
                schema: "dbo",
                table: "solicitacoes_correcao_quilometragem",
                column: "decidido_por_id");

            migrationBuilder.CreateIndex(
                name: "ux_correcao_quilometragem_solicitante_chave",
                schema: "dbo",
                table: "solicitacoes_correcao_quilometragem",
                columns: new[] { "solicitado_por_id", "chave_requisicao" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "ux_correcao_quilometragem_uso_pendente",
                schema: "dbo",
                table: "solicitacoes_correcao_quilometragem",
                column: "uso_veiculo_institucional_id",
                unique: true,
                filter: "status = 'Pendente'");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "solicitacoes_correcao_quilometragem",
                schema: "dbo");
        }
    }
}
