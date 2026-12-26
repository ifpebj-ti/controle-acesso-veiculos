using ControleAcessoVeiculos.Domain.Entities;
using ControleAcessoVeiculos.Infrastructure.Data;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
using Microsoft.Extensions.DependencyInjection;
using Npgsql;
namespace ControleAcessoVeiculos.IntegrationTests;

[Collection(IntegrationTestCollection.Name)]
public sealed class PaperReconciliationMigrationTests(ApiFactory factory)
{
    [Fact]
    public async Task UpgradeDowngradeAndUpgradePreserveExistingBusinessRows()
    {
        var ct = TestContext.Current.CancellationToken;
        using var scope = factory.Services.CreateScope();
        var source = scope.ServiceProvider.GetRequiredService<ControleAcessoVeiculosDbContext>();
        var connection = new NpgsqlConnectionStringBuilder(source.Database.GetConnectionString());
        var ownedName = "cav_paper_migration_" + Guid.NewGuid().ToString("N");
        connection.Database = "postgres";
        await using var admin = new NpgsqlConnection(connection.ConnectionString);
        await admin.OpenAsync(ct);
        await using (var create = new NpgsqlCommand($"CREATE DATABASE {ownedName}", admin)) await create.ExecuteNonQueryAsync(ct);
        try
        {
            connection.Database = ownedName;
            var options = new DbContextOptionsBuilder<ControleAcessoVeiculosDbContext>().UseNpgsql(connection.ConnectionString).Options;
            await using var db = new ControleAcessoVeiculosDbContext(options);
            var migrations = db.Database.GetMigrations().ToArray();
            var paperIndex = Array.FindIndex(migrations, id => id.EndsWith("_AddPaperReconciliation", StringComparison.Ordinal));
            Assert.True(paperIndex > 0);
            var previous = migrations[paperIndex - 1];
            var paper = migrations[paperIndex];
            var migrator = db.GetService<IMigrator>();
            await migrator.MigrateAsync(previous, ct);
            var person = new Pessoa("Pessoa fictícia preexistente");
            db.Pessoas.Add(person);
            await db.SaveChangesAsync(ct);
            await migrator.MigrateAsync(paper, ct);
            // The current model has later columns, so the lines of this older schema are counted.
            Assert.Equal(0, await CountLinesAsync(db, ct));
            Assert.Empty(await db.IncidentesContingencia.ToListAsync(ct));
            Assert.False(db.Database.HasPendingModelChanges());
            await migrator.MigrateAsync(previous, ct);
            Assert.Equal(person.Id, (await db.Pessoas.SingleAsync(ct)).Id);
            await migrator.MigrateAsync(paper, ct);
            Assert.Equal(person.Id, (await db.Pessoas.SingleAsync(ct)).Id);
            Assert.Equal(0, await CountLinesAsync(db, ct));
        }
        finally
        {
            Assert.StartsWith("cav_paper_migration_", ownedName);
            await using var ownedPool = new NpgsqlConnection(connection.ConnectionString);
            NpgsqlConnection.ClearPool(ownedPool);
            await using var drop = new NpgsqlCommand($"DROP DATABASE {ownedName} WITH (FORCE)", admin);
            await drop.ExecuteNonQueryAsync(CancellationToken.None);
        }
    }

    private static async Task<int> CountLinesAsync(ControleAcessoVeiculosDbContext db, CancellationToken ct) =>
        (await db.Database.SqlQuery<int>(
            $"""SELECT count(*)::int AS "Value" FROM dbo.reconciliacoes_contingencia""").ToListAsync(ct)).Single();
}
