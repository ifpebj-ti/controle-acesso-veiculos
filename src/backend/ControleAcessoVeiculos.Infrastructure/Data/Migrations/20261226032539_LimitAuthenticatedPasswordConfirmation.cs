using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace ControleAcessoVeiculos.Infrastructure.Data.Migrations
{
    /// <inheritdoc />
    public partial class LimitAuthenticatedPasswordConfirmation : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<int>(
                name: "falhas_confirmacao_senha",
                schema: "dbo",
                table: "usuarios",
                type: "integer",
                nullable: false,
                defaultValue: 0);

            migrationBuilder.AddColumn<DateTime>(
                name: "pausa_confirmacao_senha_ate",
                schema: "dbo",
                table: "usuarios",
                type: "timestamp with time zone",
                nullable: true);

            migrationBuilder.AddColumn<DateTime>(
                name: "primeira_falha_confirmacao_senha_em",
                schema: "dbo",
                table: "usuarios",
                type: "timestamp with time zone",
                nullable: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "falhas_confirmacao_senha",
                schema: "dbo",
                table: "usuarios");

            migrationBuilder.DropColumn(
                name: "pausa_confirmacao_senha_ate",
                schema: "dbo",
                table: "usuarios");

            migrationBuilder.DropColumn(
                name: "primeira_falha_confirmacao_senha_em",
                schema: "dbo",
                table: "usuarios");
        }
    }
}
