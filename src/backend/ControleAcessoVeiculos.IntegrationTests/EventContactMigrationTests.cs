using ControleAcessoVeiculos.Domain.Entities;
using ControleAcessoVeiculos.Infrastructure.Data;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
using Microsoft.Extensions.DependencyInjection;
using Npgsql;

namespace ControleAcessoVeiculos.IntegrationTests;

[Collection(IntegrationTestCollection.Name)]
public sealed class EventContactMigrationTests(ApiFactory factory)
{
    // Old contact, expected e-mail, expected phone.
    private static readonly (string? Contact, string? Email, string? Phone)[] Rows =
    [
        ("evento@example.test", "evento@example.test", null),
        (" espacos@example.test ", "espacos@example.test", null),
        ("+55 81 99999-0000", null, "+5581999990000"),
        ("(+55) 81 99999-0000", null, "+5581999990000"),
        ("(81) 3726.1234", null, "+558137261234"),
        ("081 99999-0000", null, "+5581999990000"),
        ("5581999990000", null, "+5581999990000"),
        ("55 99999-0000", null, "+5555999990000"),
        ("3726-1234", null, null),
        ("+1 212 555 0100", null, null),
        ("Ramal da coordenação", null, null),
        (null, null, null)
    ];

    [Fact]
    public async Task UpgradeAndDowngradePreserveEveryContact()
    {
        var ct = TestContext.Current.CancellationToken;
        using var scope = factory.Services.CreateScope();
        var source = scope.ServiceProvider.GetRequiredService<ControleAcessoVeiculosDbContext>();
        var connection = new NpgsqlConnectionStringBuilder(source.Database.GetConnectionString());
        var ownedName = "cav_contact_migration_" + Guid.NewGuid().ToString("N");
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
            var index = Array.FindIndex(migrations, id => id.EndsWith("_SplitEventResponsibleContact", StringComparison.Ordinal));
            Assert.True(index > 0);
            var migrator = db.GetService<IMigrator>();
            await migrator.MigrateAsync(migrations[index - 1], ct);
            var ids = await SeedAsync(db, ct);

            await migrator.MigrateAsync(migrations[index], ct);
            await AssertSplitAsync(db, ids, ct);

            // An event edited after the upgrade may hold both channels.
            var both = await db.EventosAcesso.SingleAsync(item => item.Id == ids[0], ct);
            both.DefinirContato("evento@example.test", "+5581988887777");
            // The previous version then rewrites only the single contact of another event.
            var stale = await db.EventosAcesso.SingleAsync(item => item.Id == ids[1], ct);
            stale.DefinirContato("desatualizado@example.test", "+5581988887777");
            await db.SaveChangesAsync(ct);
            db.ChangeTracker.Clear();
            await db.Database.ExecuteSqlAsync(
                $"UPDATE dbo.eventos_acesso SET contato_responsavel = {Rows[1].Contact} WHERE id = {ids[1]}", ct);

            // Documented step before a downgrade, in docs/development/event-authorization-query.md.
            await db.Database.ExecuteSqlRawAsync(
                """
                UPDATE dbo.eventos_acesso
                SET email_responsavel = NULL, telefone_responsavel = NULL
                WHERE contato_responsavel IS DISTINCT FROM COALESCE(email_responsavel, telefone_responsavel);
                """, ct);

            await migrator.MigrateAsync(migrations[index - 1], ct);
            Assert.Equal("evento@example.test / +5581988887777", await ReadContactAsync(db, ids[0], ct));
            for (var row = 1; row < Rows.Length; row++)
            {
                Assert.Equal(Rows[row].Contact, await ReadContactAsync(db, ids[row], ct));
            }

            await migrator.MigrateAsync(migrations[index], ct);
            var restored = await db.EventosAcesso.AsNoTracking().SingleAsync(item => item.Id == ids[0], ct);
            Assert.Equal("evento@example.test", restored.ContatoResponsavel);
            Assert.Equal("evento@example.test", restored.EmailResponsavel);
            Assert.Equal("+5581988887777", restored.TelefoneResponsavel);
            await AssertSplitAsync(db, ids, ct, skip: 1);
        }
        finally
        {
            Assert.StartsWith("cav_contact_migration_", ownedName);
            await using var ownedPool = new NpgsqlConnection(connection.ConnectionString);
            NpgsqlConnection.ClearPool(ownedPool);
            await using var drop = new NpgsqlCommand($"DROP DATABASE {ownedName} WITH (FORCE)", admin);
            await drop.ExecuteNonQueryAsync(CancellationToken.None);
        }
    }

    private static async Task<int[]> SeedAsync(ControleAcessoVeiculosDbContext db, CancellationToken ct)
    {
        var profile = new Perfil("Perfil fictício de migration");
        var person = new Pessoa("Pessoa fictícia de migration");
        db.AddRange(profile, person);
        await db.SaveChangesAsync(ct);
        var user = new Usuario("migration@example.test", "hash-ficticio", person.Id, profile.Id);
        db.Usuarios.Add(user);
        await db.SaveChangesAsync(ct);
        db.ChangeTracker.Clear();

        var ids = new int[Rows.Length];
        for (var row = 0; row < Rows.Length; row++)
        {
            ids[row] = (await db.Database.SqlQuery<int>(
                $"""
                INSERT INTO dbo.eventos_acesso
                    (nome, responsavel, contato_responsavel, inicio, fim, local_area, permite_pernoite, criado_por_id, data_criacao)
                VALUES ('Evento fictício', 'Responsável fictício', {Rows[row].Contact}, now(), now() + interval '1 day',
                    'Área fictícia', false, {user.Id}, now())
                RETURNING id AS "Value"
                """).ToListAsync(ct)).Single();
        }

        return ids;
    }

    private static async Task AssertSplitAsync(
        ControleAcessoVeiculosDbContext db,
        int[] ids,
        CancellationToken ct,
        int skip = 0)
    {
        for (var row = skip; row < Rows.Length; row++)
        {
            var stored = await db.EventosAcesso.AsNoTracking().SingleAsync(item => item.Id == ids[row], ct);
            Assert.Equal(Rows[row], (stored.ContatoResponsavel, stored.EmailResponsavel, stored.TelefoneResponsavel));
        }
    }

    private static async Task<string?> ReadContactAsync(
        ControleAcessoVeiculosDbContext db,
        int id,
        CancellationToken ct) =>
        (await db.Database.SqlQuery<string?>(
            $"""SELECT contato_responsavel AS "Value" FROM dbo.eventos_acesso WHERE id = {id}""").ToListAsync(ct)).Single();
}
