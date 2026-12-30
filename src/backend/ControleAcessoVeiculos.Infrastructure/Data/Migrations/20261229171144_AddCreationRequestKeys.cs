using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace ControleAcessoVeiculos.Infrastructure.Data.Migrations
{
    /// <inheritdoc />
    public partial class AddCreationRequestKeys : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<string>(
                name: "assinatura_requisicao",
                schema: "dbo",
                table: "pessoas",
                type: "character varying(64)",
                maxLength: 64,
                nullable: true);

            migrationBuilder.AddColumn<Guid>(
                name: "chave_requisicao",
                schema: "dbo",
                table: "pessoas",
                type: "uuid",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "assinatura_requisicao",
                schema: "dbo",
                table: "eventos_acesso",
                type: "character varying(64)",
                maxLength: 64,
                nullable: true);

            migrationBuilder.AddColumn<Guid>(
                name: "chave_requisicao",
                schema: "dbo",
                table: "eventos_acesso",
                type: "uuid",
                nullable: true);

            migrationBuilder.CreateTable(
                name: "chaves_autorizacao_motorista",
                schema: "dbo",
                columns: table => new
                {
                    autor_id = table.Column<int>(type: "integer", nullable: false),
                    chave_requisicao = table.Column<Guid>(type: "uuid", nullable: false),
                    assinatura_requisicao = table.Column<string>(type: "character varying(64)", maxLength: 64, nullable: false),
                    motorista_institucional_id = table.Column<int>(type: "integer", nullable: false),
                    registrada_em_utc = table.Column<DateTime>(type: "timestamp with time zone", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("pk_chaves_autorizacao_motorista", x => new { x.autor_id, x.chave_requisicao });
                    table.CheckConstraint("ck_chaves_autorizacao_motorista_chave", "chave_requisicao <> '00000000-0000-0000-0000-000000000000'::uuid");
                    table.ForeignKey(
                        name: "fk_chaves_autorizacao_motorista_autor",
                        column: x => x.autor_id,
                        principalSchema: "dbo",
                        principalTable: "usuarios",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "fk_chaves_autorizacao_motorista_motorista",
                        column: x => x.motorista_institucional_id,
                        principalSchema: "dbo",
                        principalTable: "motoristas_institucionais",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateIndex(
                name: "ux_pessoas_conferente_chave",
                schema: "dbo",
                table: "pessoas",
                columns: new[] { "cadastro_campus_conferido_por_id", "chave_requisicao" },
                unique: true,
                filter: "chave_requisicao IS NOT NULL");

            migrationBuilder.AddCheckConstraint(
                name: "ck_pessoas_requisicao",
                schema: "dbo",
                table: "pessoas",
                sql: "(chave_requisicao IS NULL) = (assinatura_requisicao IS NULL) AND chave_requisicao IS DISTINCT FROM '00000000-0000-0000-0000-000000000000'::uuid");

            migrationBuilder.CreateIndex(
                name: "ux_eventos_acesso_criador_chave",
                schema: "dbo",
                table: "eventos_acesso",
                columns: new[] { "criado_por_id", "chave_requisicao" },
                unique: true,
                filter: "chave_requisicao IS NOT NULL");

            migrationBuilder.AddCheckConstraint(
                name: "ck_eventos_acesso_requisicao",
                schema: "dbo",
                table: "eventos_acesso",
                sql: "(chave_requisicao IS NULL) = (assinatura_requisicao IS NULL) AND chave_requisicao IS DISTINCT FROM '00000000-0000-0000-0000-000000000000'::uuid");

            migrationBuilder.CreateIndex(
                name: "ix_chaves_autorizacao_motorista_motorista_id",
                schema: "dbo",
                table: "chaves_autorizacao_motorista",
                column: "motorista_institucional_id");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "chaves_autorizacao_motorista",
                schema: "dbo");

            migrationBuilder.DropIndex(
                name: "ux_pessoas_conferente_chave",
                schema: "dbo",
                table: "pessoas");

            migrationBuilder.DropCheckConstraint(
                name: "ck_pessoas_requisicao",
                schema: "dbo",
                table: "pessoas");

            migrationBuilder.DropIndex(
                name: "ux_eventos_acesso_criador_chave",
                schema: "dbo",
                table: "eventos_acesso");

            migrationBuilder.DropCheckConstraint(
                name: "ck_eventos_acesso_requisicao",
                schema: "dbo",
                table: "eventos_acesso");

            migrationBuilder.DropColumn(
                name: "assinatura_requisicao",
                schema: "dbo",
                table: "pessoas");

            migrationBuilder.DropColumn(
                name: "chave_requisicao",
                schema: "dbo",
                table: "pessoas");

            migrationBuilder.DropColumn(
                name: "assinatura_requisicao",
                schema: "dbo",
                table: "eventos_acesso");

            migrationBuilder.DropColumn(
                name: "chave_requisicao",
                schema: "dbo",
                table: "eventos_acesso");
        }
    }
}
