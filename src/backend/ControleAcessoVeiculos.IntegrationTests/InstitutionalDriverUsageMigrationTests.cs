using ControleAcessoVeiculos.Domain.Entities;
using ControleAcessoVeiculos.Infrastructure.Data;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
using Microsoft.Extensions.DependencyInjection;
using Npgsql;

namespace ControleAcessoVeiculos.IntegrationTests;

[Collection(IntegrationTestCollection.Name)]
public sealed class InstitutionalDriverUsageMigrationTests(ApiFactory factory)
{
    private const string MigrationName = "PreventDuplicateOpenInstitutionalDriverUsage";

    // Same query documented for the pre-check in docs/operations/versioned-container-deployment.md.
    private const string PreCheckSql =
        """
        SELECT motorista_id, count(*) AS usos_abertos, array_agg(id ORDER BY id) AS usos
        FROM dbo.usos_veiculos_institucionais
        WHERE status IN ('EmUso', 'PendenteRetorno')
        GROUP BY motorista_id
        HAVING count(*) > 1
        ORDER BY motorista_id;
        """;

    [Fact]
    public async Task MigrationStopsOnDuplicatesWithoutChangingRowsAndCanBeReversed()
    {
        var ct = TestContext.Current.CancellationToken;
        using var scope = factory.Services.CreateScope();
        var source = scope.ServiceProvider.GetRequiredService<ControleAcessoVeiculosDbContext>();
        var connection = new NpgsqlConnectionStringBuilder(source.Database.GetConnectionString());
        var ownedName = "cav_driver_migration_" + Guid.NewGuid().ToString("N");
        connection.Database = "postgres";
        await using var admin = new NpgsqlConnection(connection.ConnectionString);
        await admin.OpenAsync(ct);
        await using (var create = new NpgsqlCommand($"CREATE DATABASE {ownedName}", admin))
        {
            await create.ExecuteNonQueryAsync(ct);
        }

        try
        {
            connection.Database = ownedName;
            var options = new DbContextOptionsBuilder<ControleAcessoVeiculosDbContext>()
                .UseNpgsql(connection.ConnectionString)
                .Options;
            await using var db = new ControleAcessoVeiculosDbContext(options);
            var migrations = db.Database.GetMigrations().ToArray();
            var index = Array.FindIndex(
                migrations,
                id => id.EndsWith($"_{MigrationName}", StringComparison.Ordinal));
            Assert.True(index > 0);
            var previous = migrations[index - 1];
            var target = migrations[index];
            var migrator = db.GetService<IMigrator>();
            await migrator.MigrateAsync(previous, ct);

            var actorId = await SeedDuplicateOpenUsagesAsync(db, ct);
            var before = await ReadRowsAsync(connection.ConnectionString, ct);
            Assert.Equal(2, before.Count);
            Assert.True(await HasDuplicatesAsync(connection.ConnectionString, ct));

            var failure = await Assert.ThrowsAsync<PostgresException>(
                () => migrator.MigrateAsync(target, ct));

            Assert.Equal(PostgresErrorCodes.RaiseException, failure.SqlState);
            Assert.Contains(MigrationName, failure.MessageText, StringComparison.Ordinal);
            Assert.Contains("Nenhum registro foi alterado", failure.MessageText, StringComparison.Ordinal);
            Assert.DoesNotContain("Motorista fictício", failure.ToString(), StringComparison.Ordinal);
            Assert.Equal(before, await ReadRowsAsync(connection.ConnectionString, ct));
            Assert.DoesNotContain(target, await db.Database.GetAppliedMigrationsAsync(ct));

            var pending = await db.UsosVeiculosInstitucionais.OrderBy(item => item.Id).FirstAsync(ct);
            pending.RegistrarRetorno(pending.DataHoraSaida.AddHours(1), 1010, actorId);
            await db.SaveChangesAsync(ct);
            Assert.False(await HasDuplicatesAsync(connection.ConnectionString, ct));
            var resolved = await ReadRowsAsync(connection.ConnectionString, ct);

            // Deployments use the idempotent script, so it must work twice.
            var script = migrator.GenerateScript(
                previous,
                target,
                MigrationsSqlGenerationOptions.Idempotent);
            await ExecuteAsync(connection.ConnectionString, script, ct);
            await ExecuteAsync(connection.ConnectionString, script, ct);
            Assert.Contains(target, await db.Database.GetAppliedMigrationsAsync(ct));
            Assert.Equal(resolved, await ReadRowsAsync(connection.ConnectionString, ct));

            await migrator.MigrateAsync(previous, ct);
            Assert.DoesNotContain(target, await db.Database.GetAppliedMigrationsAsync(ct));
            Assert.Equal(resolved, await ReadRowsAsync(connection.ConnectionString, ct));

            await migrator.MigrateAsync(target, ct);
            Assert.Contains(target, await db.Database.GetAppliedMigrationsAsync(ct));
            Assert.Equal(resolved, await ReadRowsAsync(connection.ConnectionString, ct));
            Assert.False(db.Database.HasPendingModelChanges());
        }
        finally
        {
            Assert.StartsWith("cav_driver_migration_", ownedName);
            await using var ownedPool = new NpgsqlConnection(connection.ConnectionString);
            NpgsqlConnection.ClearPool(ownedPool);
            await using var drop = new NpgsqlCommand($"DROP DATABASE {ownedName} WITH (FORCE)", admin);
            await drop.ExecuteNonQueryAsync(CancellationToken.None);
        }
    }

    private static async Task<int> SeedDuplicateOpenUsagesAsync(
        ControleAcessoVeiculosDbContext db,
        CancellationToken ct)
    {
        var profile = new Perfil("Perfil fictício de migração", "Perfil exclusivo de teste.");
        var driver = new Pessoa("Motorista fictício");
        var firstVehicle = new Veiculo(null, "Van", "FROTA-MIGRACAO-1", true);
        var secondVehicle = new Veiculo(null, "Van", "FROTA-MIGRACAO-2", true);
        db.AddRange(profile, driver, firstVehicle, secondVehicle);
        await db.SaveChangesAsync(ct);
        var actor = new Usuario("migration@example.test", "test-only-hash", driver.Id, profile.Id);
        db.Add(actor);
        await db.SaveChangesAsync(ct);

        var departure = new DateTime(2026, 12, 1, 12, 0, 0, DateTimeKind.Utc);
        db.AddRange(
            new UsoVeiculoInstitucional(firstVehicle.Id, driver.Id, departure, 1000, "Itinerário fictício", actor.Id),
            new UsoVeiculoInstitucional(secondVehicle.Id, driver.Id, departure, 1000, "Itinerário fictício", actor.Id));
        await db.SaveChangesAsync(ct);
        return actor.Id;
    }

    private static async Task<List<string>> ReadRowsAsync(string connectionString, CancellationToken ct)
    {
        await using var connection = new NpgsqlConnection(connectionString);
        await connection.OpenAsync(ct);
        await using var command = new NpgsqlCommand(
            "SELECT to_jsonb(usage)::text FROM dbo.usos_veiculos_institucionais AS usage ORDER BY id;",
            connection);
        await using var reader = await command.ExecuteReaderAsync(ct);
        var rows = new List<string>();
        while (await reader.ReadAsync(ct))
        {
            rows.Add(reader.GetString(0));
        }

        return rows;
    }

    private static async Task<bool> HasDuplicatesAsync(string connectionString, CancellationToken ct)
    {
        await using var connection = new NpgsqlConnection(connectionString);
        await connection.OpenAsync(ct);
        await using var command = new NpgsqlCommand(PreCheckSql, connection);
        await using var reader = await command.ExecuteReaderAsync(ct);
        return await reader.ReadAsync(ct);
    }

    private static async Task ExecuteAsync(string connectionString, string sql, CancellationToken ct)
    {
        await using var connection = new NpgsqlConnection(connectionString);
        await connection.OpenAsync(ct);
        await using var command = new NpgsqlCommand(sql, connection);
        await command.ExecuteNonQueryAsync(ct);
    }
}
