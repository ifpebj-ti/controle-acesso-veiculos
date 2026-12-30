using ControleAcessoVeiculos.Domain.Entities;
using ControleAcessoVeiculos.Infrastructure.Data;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
using Microsoft.Extensions.DependencyInjection;
using Npgsql;

namespace ControleAcessoVeiculos.IntegrationTests;

[Collection(IntegrationTestCollection.Name)]
public sealed class PasswordConfirmationMigrationTests(ApiFactory factory)
{
    [Fact]
    public async Task UpgradeAndDowngradePreserveExistingAccounts()
    {
        var ct = TestContext.Current.CancellationToken;
        using var scope = factory.Services.CreateScope();
        var source = scope.ServiceProvider.GetRequiredService<ControleAcessoVeiculosDbContext>();
        var connection = new NpgsqlConnectionStringBuilder(source.Database.GetConnectionString());
        var ownedName = "cav_confirmation_migration_" + Guid.NewGuid().ToString("N");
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
            var index = Array.FindIndex(migrations, id => id.EndsWith("_LimitAuthenticatedPasswordConfirmation", StringComparison.Ordinal));
            Assert.True(index > 0);
            var migrator = db.GetService<IMigrator>();
            await migrator.MigrateAsync(migrations[index - 1], ct);
            var profile = new Perfil("Perfil fictício de migration");
            var personId = await LegacyPersonSeed.InsertAsync(db, "Pessoa fictícia de migration", ct);
            db.Add(profile);
            await db.SaveChangesAsync(ct);
            var userId = await LegacyUserSeed.InsertAsync(db, personId, profile.Id, ct);

            await migrator.MigrateAsync(migrations[index], ct);
            await AssertCleanAccountAsync(db, userId, ct);
            await db.Database.ExecuteSqlAsync(
                $"UPDATE dbo.usuarios SET falhas_confirmacao_senha = 5, pausa_confirmacao_senha_ate = now() WHERE id = {userId}", ct);

            await migrator.MigrateAsync(migrations[index - 1], ct);
            Assert.Equal(0, await CountColumnsAsync(db, ct));
            Assert.Equal("migration@example.test", (await db.Database.SqlQuery<string>(
                $"""SELECT email AS "Value" FROM dbo.usuarios WHERE id = {userId}""").ToListAsync(ct)).Single());

            await migrator.MigrateAsync(migrations[index], ct);
            Assert.Equal(3, await CountColumnsAsync(db, ct));
            await AssertCleanAccountAsync(db, userId, ct);
        }
        finally
        {
            Assert.StartsWith("cav_confirmation_migration_", ownedName);
            await using var ownedPool = new NpgsqlConnection(connection.ConnectionString);
            NpgsqlConnection.ClearPool(ownedPool);
            await using var drop = new NpgsqlCommand($"DROP DATABASE {ownedName} WITH (FORCE)", admin);
            await drop.ExecuteNonQueryAsync(CancellationToken.None);
        }
    }

    private static async Task AssertCleanAccountAsync(
        ControleAcessoVeiculosDbContext db, int userId, CancellationToken ct)
    {
        var user = await db.Usuarios.AsNoTracking().SingleAsync(item => item.Id == userId, ct);
        Assert.Equal("migration@example.test", user.Email);
        Assert.Equal(0, user.FalhasConfirmacaoSenha);
        Assert.Null(user.PrimeiraFalhaConfirmacaoSenhaEm);
        Assert.Null(user.PausaConfirmacaoSenhaAte);
    }

    private static async Task<int> CountColumnsAsync(ControleAcessoVeiculosDbContext db, CancellationToken ct) =>
        (await db.Database.SqlQuery<int>(
            $"""
            SELECT count(*)::int AS "Value" FROM information_schema.columns
            WHERE table_schema = 'dbo' AND table_name = 'usuarios' AND column_name LIKE '%confirmacao_senha%'
            """).ToListAsync(ct)).Single();
}
