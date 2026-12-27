using ControleAcessoVeiculos.Infrastructure.Data;
using Microsoft.EntityFrameworkCore;

namespace ControleAcessoVeiculos.IntegrationTests;

/// <summary>
/// Migration tests stop at older schemas, so this writes only the columns that an application without the exit
/// deadline knows. It also stands for that version while it still runs on the new schema.
/// </summary>
internal static class LegacyAccessSeed
{
    public static async Task<int> AddOpenAsync(ControleAcessoVeiculosDbContext db, int vehicleId, int personId,
        int categoryId, DateTime entryAtUtc, int actorId, CancellationToken ct) =>
        (await db.Database.SqlQuery<int>(
            $"""
            INSERT INTO dbo.registros_acesso
                (veiculo_id, pessoa_id, categoria_acesso_id, data_hora_entrada, objetivo, status, criado_por_id, data_criacao)
            VALUES ({vehicleId}, {personId}, {categoryId}, {entryAtUtc}, 'Visita fictícia', 'Aberto', {actorId}, {entryAtUtc})
            RETURNING id AS "Value"
            """).ToListAsync(ct)).Single();

    public static async Task<int> CopyAsOpenAsync(
        ControleAcessoVeiculosDbContext db, int accessId, CancellationToken ct) =>
        (await db.Database.SqlQuery<int>(
            $"""
            INSERT INTO dbo.registros_acesso
                (veiculo_id, pessoa_id, categoria_acesso_id, data_hora_entrada, objetivo, status, criado_por_id, data_criacao)
            SELECT veiculo_id, pessoa_id, categoria_acesso_id, data_hora_entrada, objetivo, 'Aberto', criado_por_id, data_criacao
            FROM dbo.registros_acesso WHERE id = {accessId}
            RETURNING id AS "Value"
            """).ToListAsync(ct)).Single();
}
