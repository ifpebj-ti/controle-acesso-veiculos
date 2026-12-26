using ControleAcessoVeiculos.Infrastructure.Data;
using Microsoft.EntityFrameworkCore;

namespace ControleAcessoVeiculos.IntegrationTests;

internal static class LegacyUserSeed
{
    // Migration tests stop at older schemas, so this uses only columns that already existed there.
    public static async Task<int> InsertAsync(
        ControleAcessoVeiculosDbContext db,
        int personId,
        int profileId,
        CancellationToken cancellationToken) =>
        (await db.Database.SqlQuery<int>(
            $"""
            INSERT INTO dbo.usuarios
                (email, senha_hash, metodo_autenticacao, pessoa_id, perfil_id, ativo, data_criacao)
            VALUES ('migration@example.test', 'migration-fixture-not-a-login-hash', 'Local',
                {personId}, {profileId}, true, CURRENT_TIMESTAMP)
            RETURNING id AS "Value"
            """).ToListAsync(cancellationToken)).Single();
}
