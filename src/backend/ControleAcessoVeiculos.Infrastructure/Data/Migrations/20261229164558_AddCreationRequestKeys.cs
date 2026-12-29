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
                table: "motoristas_institucionais",
                type: "character varying(64)",
                maxLength: 64,
                nullable: true);

            migrationBuilder.AddColumn<Guid>(
                name: "chave_requisicao",
                schema: "dbo",
                table: "motoristas_institucionais",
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
                name: "ux_motoristas_institucionais_criador_chave",
                schema: "dbo",
                table: "motoristas_institucionais",
                columns: new[] { "criado_por_id", "chave_requisicao" },
                unique: true,
                filter: "chave_requisicao IS NOT NULL");

            migrationBuilder.AddCheckConstraint(
                name: "ck_motoristas_institucionais_requisicao",
                schema: "dbo",
                table: "motoristas_institucionais",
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
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropIndex(
                name: "ux_pessoas_conferente_chave",
                schema: "dbo",
                table: "pessoas");

            migrationBuilder.DropCheckConstraint(
                name: "ck_pessoas_requisicao",
                schema: "dbo",
                table: "pessoas");

            migrationBuilder.DropIndex(
                name: "ux_motoristas_institucionais_criador_chave",
                schema: "dbo",
                table: "motoristas_institucionais");

            migrationBuilder.DropCheckConstraint(
                name: "ck_motoristas_institucionais_requisicao",
                schema: "dbo",
                table: "motoristas_institucionais");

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
                table: "motoristas_institucionais");

            migrationBuilder.DropColumn(
                name: "chave_requisicao",
                schema: "dbo",
                table: "motoristas_institucionais");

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
