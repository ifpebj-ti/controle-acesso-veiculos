using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace ControleAcessoVeiculos.Infrastructure.Data.Migrations
{
    /// <inheritdoc />
    public partial class SplitEventResponsibleContact : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<string>(
                name: "email_responsavel",
                schema: "dbo",
                table: "eventos_acesso",
                type: "character varying(254)",
                maxLength: 254,
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "telefone_responsavel",
                schema: "dbo",
                table: "eventos_acesso",
                type: "character varying(20)",
                maxLength: 20,
                nullable: true);

            migrationBuilder.AddCheckConstraint(
                name: "ck_eventos_acesso_telefone_responsavel",
                schema: "dbo",
                table: "eventos_acesso",
                sql: "telefone_responsavel ~ '^\\+55[1-9][1-9](9[0-9]{8}|[2-5][0-9]{7})$'");

            // contato_responsavel is kept as it is. Values that are neither an e-mail nor a Brazilian
            // number with area code stay only there, so no contact is lost.
            migrationBuilder.Sql(
                """
                UPDATE dbo.eventos_acesso
                SET email_responsavel = split_part(contato_responsavel, ' / ', 1),
                    telefone_responsavel = split_part(contato_responsavel, ' / ', 2),
                    contato_responsavel = split_part(contato_responsavel, ' / ', 1)
                WHERE contato_responsavel ~
                    '^[^[:space:]@]+@[^[:space:]@]+ / \+55[1-9][1-9](9[0-9]{8}|[2-5][0-9]{7})$';

                UPDATE dbo.eventos_acesso
                SET email_responsavel = btrim(contato_responsavel)
                WHERE email_responsavel IS NULL
                    AND btrim(contato_responsavel) ~ '^[^[:space:]@]+@[^[:space:]@]+$';

                WITH informed AS (
                    SELECT id,
                        contato_responsavel LIKE '%+%' AS international,
                        regexp_replace(contato_responsavel, '[^0-9]', '', 'g') AS digits
                    FROM dbo.eventos_acesso
                    WHERE email_responsavel IS NULL
                        AND btrim(contato_responsavel) ~ '^\(?\+?[0-9() .-]+$'
                ), national AS (
                    SELECT id,
                        CASE
                            WHEN international AND digits NOT LIKE '55%' THEN NULL
                            WHEN international OR (digits LIKE '55%' AND length(digits) IN (12, 13))
                                THEN substr(digits, 3)
                            ELSE digits
                        END AS digits
                    FROM informed
                ), normalized AS (
                    SELECT id,
                        '+55' || CASE
                            WHEN digits LIKE '0%' AND length(digits) IN (11, 12) THEN substr(digits, 2)
                            ELSE digits
                        END AS phone
                    FROM national
                )
                UPDATE dbo.eventos_acesso AS event
                SET telefone_responsavel = normalized.phone
                FROM normalized
                WHERE event.id = normalized.id
                    AND normalized.phone ~ '^\+55[1-9][1-9](9[0-9]{8}|[2-5][0-9]{7})$';
                """);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            // The previous version has a single column; keep both channels in it. Up splits them again.
            // A different single contact was written later by that version and must be preserved.
            migrationBuilder.Sql(
                """
                UPDATE dbo.eventos_acesso
                SET contato_responsavel = email_responsavel || ' / ' || telefone_responsavel
                WHERE contato_responsavel = email_responsavel
                    AND telefone_responsavel IS NOT NULL
                    AND length(email_responsavel) + length(telefone_responsavel) + 3 <= 254;
                """);

            migrationBuilder.DropCheckConstraint(
                name: "ck_eventos_acesso_telefone_responsavel",
                schema: "dbo",
                table: "eventos_acesso");

            migrationBuilder.DropColumn(
                name: "email_responsavel",
                schema: "dbo",
                table: "eventos_acesso");

            migrationBuilder.DropColumn(
                name: "telefone_responsavel",
                schema: "dbo",
                table: "eventos_acesso");
        }
    }
}
