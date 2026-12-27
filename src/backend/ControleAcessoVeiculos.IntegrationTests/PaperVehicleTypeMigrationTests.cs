using ControleAcessoVeiculos.Domain.Entities;
using ControleAcessoVeiculos.Infrastructure.Data;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
using Microsoft.Extensions.DependencyInjection;
using Npgsql;

namespace ControleAcessoVeiculos.IntegrationTests;

[Collection(IntegrationTestCollection.Name)]
public sealed class PaperVehicleTypeMigrationTests(ApiFactory factory)
{
    [Fact]
    public async Task UpgradeAndDowngradeKeepTheLinesAndNeverGuessTheTypedType()
    {
        var ct = TestContext.Current.CancellationToken;
        using var scope = factory.Services.CreateScope();
        var source = scope.ServiceProvider.GetRequiredService<ControleAcessoVeiculosDbContext>();
        var connection = new NpgsqlConnectionStringBuilder(source.Database.GetConnectionString());
        var ownedName = "cav_paper_type_migration_" + Guid.NewGuid().ToString("N");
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
            var index = Array.FindIndex(migrations, id => id.EndsWith("_AddPaperVehicleType", StringComparison.Ordinal));
            Assert.True(index > 0);
            var migrator = db.GetService<IMigrator>();
            await migrator.MigrateAsync(migrations[index - 1], ct);
            var accessId = await SeedLegacyLineAsync(db, ct);
            var before = await ReadLineAsync(db, ct);

            await migrator.MigrateAsync(migrations[index], ct);
            Assert.Equal(before, await ReadLineAsync(db, ct));
            // The vehicle has a type, but nobody knows whether the sheet had the same one.
            await AssertNoTypedTypeAsync(db, accessId, ct);
            await db.Database.ExecuteSqlAsync(
                $"UPDATE dbo.reconciliacoes_contingencia SET tipo_veiculo_papel = 'Van'", ct);
            Assert.Equal("Van", (await db.ReconciliacoesContingencia.AsNoTracking().SingleAsync(ct)).TipoVeiculoNoPapel);

            await migrator.MigrateAsync(migrations[index - 1], ct);
            Assert.Equal(0, await CountColumnsAsync(db, ct));
            Assert.Equal(before, await ReadLineAsync(db, ct));

            await migrator.MigrateAsync(migrations[index], ct);
            Assert.Equal(1, await CountColumnsAsync(db, ct));
            await AssertNoTypedTypeAsync(db, accessId, ct);
        }
        finally
        {
            Assert.StartsWith("cav_paper_type_migration_", ownedName);
            await using var ownedPool = new NpgsqlConnection(connection.ConnectionString);
            NpgsqlConnection.ClearPool(ownedPool);
            await using var drop = new NpgsqlCommand($"DROP DATABASE {ownedName} WITH (FORCE)", admin);
            await drop.ExecuteNonQueryAsync(CancellationToken.None);
        }
    }

    [Fact]
    public async Task DowngradeStopsWhileARefusedLineWasTypedAgain()
    {
        var ct = TestContext.Current.CancellationToken;
        using var scope = factory.Services.CreateScope();
        var source = scope.ServiceProvider.GetRequiredService<ControleAcessoVeiculosDbContext>();
        var connection = new NpgsqlConnectionStringBuilder(source.Database.GetConnectionString());
        var ownedName = "cav_paper_retype_migration_" + Guid.NewGuid().ToString("N");
        connection.Database = "postgres";
        await using var admin = new NpgsqlConnection(connection.ConnectionString);
        await admin.OpenAsync(ct);
        await using (var create = new NpgsqlCommand($"CREATE DATABASE {ownedName}", admin)) await create.ExecuteNonQueryAsync(ct);
        try
        {
            connection.Database = ownedName;
            await using var db = new ControleAcessoVeiculosDbContext(
                new DbContextOptionsBuilder<ControleAcessoVeiculosDbContext>().UseNpgsql(connection.ConnectionString).Options);
            var migrations = db.Database.GetMigrations().ToArray();
            var index = Array.FindIndex(migrations, id => id.EndsWith("_AllowRetypingRefusedPaperLine", StringComparison.Ordinal));
            Assert.True(index > 0);
            var migrator = db.GetService<IMigrator>();
            await migrator.MigrateAsync(migrations[index], ct);
            var refusedId = await SeedLegacyLineAsync(db, ct);
            // Without a repeated number both directions work.
            await migrator.MigrateAsync(migrations[index - 1], ct);
            await migrator.MigrateAsync(migrations[index], ct);

            var reviewerPerson = new Pessoa("Pessoa fictícia que confere");
            db.Pessoas.Add(reviewerPerson);
            await db.SaveChangesAsync(ct);
            var reviewer = new Usuario("review@example.test", "fictitious-hash", reviewerPerson.Id,
                (await db.Usuarios.SingleAsync(ct)).PerfilId);
            db.Usuarios.Add(reviewer);
            await db.SaveChangesAsync(ct);
            await db.Database.ExecuteSqlAsync(
                $"""
                UPDATE dbo.registros_acesso SET status = 'Encerrado', tipo_encerramento = 'Regular',
                    data_hora_saida = data_hora_entrada + interval '5 minutes', atualizado_por_id = criado_por_id,
                    encerrado_por_id = criado_por_id
                WHERE id = {refusedId}
                """, ct);
            var againId = await LegacyAccessSeed.CopyAsOpenAsync(db, refusedId, ct);
            await db.Database.ExecuteSqlAsync(
                $"""
                UPDATE dbo.reconciliacoes_contingencia SET status = 'Recusada', conferido_por_id = {reviewer.Id},
                    conferido_em_utc = digitado_em_utc, motivo_conferencia = 'Recusa fictícia.';
                INSERT INTO dbo.reconciliacoes_contingencia (registro_acesso_id, incidente_id, numero_linha, chave_intencao,
                    assinatura_intencao, referencia_autor_papel, digitado_por_id, entrada_observada_utc, digitado_em_utc,
                    justificativa, status)
                SELECT {againId}, incidente_id, numero_linha, gen_random_uuid(), assinatura_intencao, referencia_autor_papel,
                    digitado_por_id, entrada_observada_utc, digitado_em_utc, justificativa, 'Pendente'
                FROM dbo.reconciliacoes_contingencia WHERE registro_acesso_id = {refusedId}
                """, ct);

            var stopped = await Assert.ThrowsAsync<PostgresException>(() => migrator.MigrateAsync(migrations[index - 1], ct));
            Assert.Contains("digitadas de novo", stopped.MessageText, StringComparison.Ordinal);
            Assert.Equal(2, await db.ReconciliacoesContingencia.CountAsync(ct));
        }
        finally
        {
            Assert.StartsWith("cav_paper_retype_migration_", ownedName);
            await using var ownedPool = new NpgsqlConnection(connection.ConnectionString);
            NpgsqlConnection.ClearPool(ownedPool);
            await using var drop = new NpgsqlCommand($"DROP DATABASE {ownedName} WITH (FORCE)", admin);
            await drop.ExecuteNonQueryAsync(CancellationToken.None);
        }
    }

    private static async Task<int> SeedLegacyLineAsync(ControleAcessoVeiculosDbContext db, CancellationToken ct)
    {
        var entry = new DateTime(2026, 11, 14, 10, 0, 0, DateTimeKind.Utc);
        var profile = new Perfil("Perfil fictício de migration");
        var person = new Pessoa("Pessoa fictícia de migration");
        var category = new CategoriaAcesso("Categoria fictícia de migration");
        var vehicle = new Veiculo("ABC1D23", "Automóvel", null, false);
        db.AddRange(profile, person, category, vehicle);
        await db.SaveChangesAsync(ct);
        var user = new Usuario("migration@example.test", "fictitious-hash", person.Id, profile.Id);
        db.Usuarios.Add(user);
        await db.SaveChangesAsync(ct);
        var accessId = await LegacyAccessSeed.AddOpenAsync(db, vehicle.Id, person.Id, category.Id, entry, user.Id, ct);
        var incident = new IncidenteContingencia(Guid.NewGuid(), "Folha fictícia", entry.AddHours(-1), entry.AddHours(1),
            user.Id, entry.AddHours(2));
        db.IncidentesContingencia.Add(incident);
        await db.SaveChangesAsync(ct);
        await db.Database.ExecuteSqlAsync(
            $"""
            INSERT INTO dbo.reconciliacoes_contingencia (registro_acesso_id, incidente_id, numero_linha, chave_intencao,
                assinatura_intencao, referencia_autor_papel, digitado_por_id, entrada_observada_utc, digitado_em_utc,
                justificativa, status)
            VALUES ({accessId}, {incident.ChaveIncidente}, 1, {Guid.NewGuid()}, {new string('a', 64)}, 'Autor fictício',
                {user.Id}, {entry}, {entry.AddHours(3)}, 'Transcrição da folha fictícia.', 'Pendente')
            """, ct);
        return accessId;
    }

    private static async Task<string> ReadLineAsync(ControleAcessoVeiculosDbContext db, CancellationToken ct) =>
        (await db.Database.SqlQuery<string>(
            $"""
            SELECT (to_jsonb(line) - 'tipo_veiculo_papel')::text AS "Value"
            FROM dbo.reconciliacoes_contingencia line
            """).ToListAsync(ct)).Single();

    private static async Task AssertNoTypedTypeAsync(
        ControleAcessoVeiculosDbContext db, int accessId, CancellationToken ct)
    {
        var line = await db.ReconciliacoesContingencia.AsNoTracking().SingleAsync(ct);
        Assert.Equal(accessId, line.RegistroAcessoId);
        Assert.Null(line.TipoVeiculoNoPapel);
        Assert.Equal("Automóvel", (await db.Veiculos.AsNoTracking().SingleAsync(ct)).Tipo);
    }

    private static async Task<int> CountColumnsAsync(ControleAcessoVeiculosDbContext db, CancellationToken ct) =>
        (await db.Database.SqlQuery<int>(
            $"""
            SELECT count(*)::int AS "Value" FROM information_schema.columns
            WHERE table_schema = 'dbo' AND table_name = 'reconciliacoes_contingencia'
                AND column_name = 'tipo_veiculo_papel'
            """).ToListAsync(ct)).Single();
}
