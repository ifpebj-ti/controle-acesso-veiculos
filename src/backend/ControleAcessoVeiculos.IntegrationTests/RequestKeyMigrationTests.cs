using ControleAcessoVeiculos.Domain.Entities;
using ControleAcessoVeiculos.Infrastructure.Data;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
using Microsoft.Extensions.DependencyInjection;
using Npgsql;

namespace ControleAcessoVeiculos.IntegrationTests;

[Collection(IntegrationTestCollection.Name)]
public sealed class RequestKeyMigrationTests(ApiFactory factory)
{
    private static readonly string[] Tables = ["eventos_acesso", "motoristas_institucionais", "pessoas"];

    [Fact]
    public async Task UpgradeAndDowngradeKeepEveryRowAndTheIndexRefusesARepeatedKey()
    {
        var ct = TestContext.Current.CancellationToken;
        using var scope = factory.Services.CreateScope();
        var source = scope.ServiceProvider.GetRequiredService<ControleAcessoVeiculosDbContext>();
        var connection = new NpgsqlConnectionStringBuilder(source.Database.GetConnectionString());
        var ownedName = "cav_request_key_migration_" + Guid.NewGuid().ToString("N");
        connection.Database = "postgres";
        await using var admin = new NpgsqlConnection(connection.ConnectionString);
        await admin.OpenAsync(ct);
        await using (var create = new NpgsqlCommand($"CREATE DATABASE {ownedName}", admin)) await create.ExecuteNonQueryAsync(ct);
        try
        {
            connection.Database = ownedName;
            await using var db = new ControleAcessoVeiculosDbContext(
                new DbContextOptionsBuilder<ControleAcessoVeiculosDbContext>().UseNpgsql(connection.ConnectionString).Options);
            Assert.False(db.Database.HasPendingModelChanges());
            var migrations = db.Database.GetMigrations().ToArray();
            var index = Array.FindIndex(migrations, id => id.EndsWith("_AddCreationRequestKeys", StringComparison.Ordinal));
            Assert.True(index > 0);
            var migrator = db.GetService<IMigrator>();
            await migrator.MigrateAsync(migrations[index - 1], ct);
            var profile = new Perfil("Perfil fictício de migration");
            db.Add(profile);
            await db.SaveChangesAsync(ct);
            var userId = await LegacyUserSeed.InsertAsync(
                db, await LegacyPersonSeed.InsertAsync(db, "Pessoa fictícia de migration", ct), profile.Id, ct);
            await AddRowsAsync(db, userId, ct);
            var before = await RowsAsync(db, ct);
            var indexes = await IndexesAsync(db, ct);

            await migrator.MigrateAsync(migrations[index], ct);
            Assert.Equal(before, await RowsAsync(db, ct));
            // The previous version keeps writing without knowing the columns.
            await AddRowsAsync(db, userId, ct);
            await AssertKeyRulesAsync(db, userId, ct);
            before = await RowsAsync(db, ct);

            await migrator.MigrateAsync(migrations[index - 1], ct);
            Assert.Equal(before, await RowsAsync(db, ct));
            Assert.Equal(indexes, await IndexesAsync(db, ct));
            Assert.Equal(0, await CountColumnsAsync(db, ct));
            Assert.Equal(0, await CountKeyTablesAsync(db, ct));

            await migrator.MigrateAsync(migrations[index], ct);
            Assert.Equal(before, await RowsAsync(db, ct));
            Assert.Equal(4, await CountColumnsAsync(db, ct));
            Assert.Equal(1, await CountKeyTablesAsync(db, ct));
        }
        finally
        {
            Assert.StartsWith("cav_request_key_migration_", ownedName);
            await using var ownedPool = new NpgsqlConnection(connection.ConnectionString);
            NpgsqlConnection.ClearPool(ownedPool);
            await using var drop = new NpgsqlCommand($"DROP DATABASE {ownedName} WITH (FORCE)", admin);
            await drop.ExecuteNonQueryAsync(CancellationToken.None);
        }
    }

    private static async Task AddRowsAsync(ControleAcessoVeiculosDbContext db, int userId, CancellationToken ct)
    {
        var driverId = await LegacyPersonSeed.InsertAsync(db, "Motorista fictício de migration", ct);
        await db.Database.ExecuteSqlAsync(
            $"""
            INSERT INTO dbo.motoristas_institucionais (pessoa_id, criado_por_id, data_criacao)
            VALUES ({driverId}, {userId}, now());
            INSERT INTO dbo.pessoas (nome, data_criacao, cadastro_campus_conferido_por_id)
            VALUES ('Condutor fictício de migration', now(), {userId});
            INSERT INTO dbo.eventos_acesso
                (nome, responsavel, inicio, fim, local_area, permite_pernoite, criado_por_id, data_criacao)
            VALUES ('Evento fictício', 'Responsável fictício', now(), now() + interval '1 day', 'Área fictícia',
                false, {userId}, now())
            """, ct);
    }

    // Two rows of the same person were added to each table, so the same key must stop at the second.
    private static async Task AssertKeyRulesAsync(ControleAcessoVeiculosDbContext db, int userId, CancellationToken ct)
    {
        foreach (var (table, actor, unique) in new[]
        {
            ("eventos_acesso", "criado_por_id", "ux_eventos_acesso_criador_chave"),
            ("pessoas", "cadastro_campus_conferido_por_id", "ux_pessoas_conferente_chave")
        })
        {
            Assert.Equal(unique, await RefusedByAsync(table, actor, "'11111111-1111-4111-8111-111111111111'", "repeat('a', 64)"));
            Assert.Equal($"ck_{table}_requisicao", await RefusedByAsync(table, actor, "gen_random_uuid()", "NULL"));
            Assert.Equal($"ck_{table}_requisicao",
                await RefusedByAsync(table, actor, "'00000000-0000-0000-0000-000000000000'", "repeat('a', 64)"));
        }

        // A driver keeps one row for each accepted request: another key is stored, the same one is refused.
        var repeated = Guid.NewGuid();
        await AddDriverKeyAsync(Guid.NewGuid());
        await AddDriverKeyAsync(repeated);
        Assert.Equal("pk_chaves_autorizacao_motorista",
            (await Assert.ThrowsAsync<PostgresException>(() => AddDriverKeyAsync(repeated))).ConstraintName);
        Assert.Equal("ck_chaves_autorizacao_motorista_chave",
            (await Assert.ThrowsAsync<PostgresException>(() => AddDriverKeyAsync(Guid.Empty))).ConstraintName);

        Task<int> AddDriverKeyAsync(Guid key) => db.Database.ExecuteSqlAsync(
            $"""
            INSERT INTO dbo.chaves_autorizacao_motorista
                (autor_id, chave_requisicao, assinatura_requisicao, motorista_institucional_id, registrada_em_utc)
            SELECT {userId}, {key}, repeat('a', 64), min(id), now() FROM dbo.motoristas_institucionais
            """, ct);

        async Task<string?> RefusedByAsync(string table, string actor, string key, string signature)
        {
            // Every fragment is a constant of this test.
            var sql = $"UPDATE dbo.{table} SET chave_requisicao = {key}, assinatura_requisicao = {signature} WHERE {actor} = {userId}";
            return (await Assert.ThrowsAsync<PostgresException>(() => db.Database.ExecuteSqlRawAsync(sql, ct))).ConstraintName;
        }
    }

    private static async Task<List<string>> RowsAsync(ControleAcessoVeiculosDbContext db, CancellationToken ct) =>
        await db.Database.SqlQuery<string>(
            $"""
            SELECT row AS "Value" FROM (
                SELECT 'e' || (to_jsonb(e) - 'chave_requisicao' - 'assinatura_requisicao')::text AS row FROM dbo.eventos_acesso e
                UNION ALL
                SELECT 'm' || (to_jsonb(m) - 'chave_requisicao' - 'assinatura_requisicao')::text FROM dbo.motoristas_institucionais m
                UNION ALL
                SELECT 'p' || (to_jsonb(p) - 'chave_requisicao' - 'assinatura_requisicao')::text FROM dbo.pessoas p
            ) AS rows ORDER BY row
            """).ToListAsync(ct);

    private static async Task<List<string>> IndexesAsync(ControleAcessoVeiculosDbContext db, CancellationToken ct) =>
        await db.Database.SqlQuery<string>(
            $"""
            SELECT indexdef AS "Value" FROM pg_indexes
            WHERE schemaname = 'dbo' AND tablename = ANY ({Tables}) ORDER BY indexdef
            """).ToListAsync(ct);

    private static async Task<int> CountKeyTablesAsync(ControleAcessoVeiculosDbContext db, CancellationToken ct) =>
        (await db.Database.SqlQuery<int>(
            $"""
            SELECT count(*)::int AS "Value" FROM pg_tables
            WHERE schemaname = 'dbo' AND tablename = 'chaves_autorizacao_motorista'
            """).ToListAsync(ct)).Single();

    private static async Task<int> CountColumnsAsync(ControleAcessoVeiculosDbContext db, CancellationToken ct) =>
        (await db.Database.SqlQuery<int>(
            $"""
            SELECT count(*)::int AS "Value" FROM information_schema.columns
            WHERE table_schema = 'dbo' AND table_name = ANY ({Tables})
                AND column_name IN ('chave_requisicao', 'assinatura_requisicao')
            """).ToListAsync(ct)).Single();
}
