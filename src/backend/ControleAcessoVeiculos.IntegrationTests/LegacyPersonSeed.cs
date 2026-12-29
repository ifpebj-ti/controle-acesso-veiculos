using ControleAcessoVeiculos.Infrastructure.Data;
using Microsoft.EntityFrameworkCore;

namespace ControleAcessoVeiculos.IntegrationTests;

internal static class LegacyPersonSeed
{
    // Migration tests stop at older schemas, so this uses only columns that already existed there.
    public static async Task<int> InsertAsync(
        ControleAcessoVeiculosDbContext db,
        string name,
        CancellationToken cancellationToken) =>
        (await db.Database.SqlQuery<int>(
            $"""
            INSERT INTO dbo.pessoas (nome, data_criacao)
            VALUES ({name}, CURRENT_TIMESTAMP)
            RETURNING id AS "Value"
            """).ToListAsync(cancellationToken)).Single();
}
