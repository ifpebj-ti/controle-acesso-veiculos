using System.Globalization;
using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using ControleAcessoVeiculos.Application.AccessRecords;
using ControleAcessoVeiculos.Application.Authorization;
using ControleAcessoVeiculos.Domain.Entities;
using ControleAcessoVeiculos.Domain.Enums;
using ControleAcessoVeiculos.Infrastructure.Data;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
using Microsoft.Extensions.DependencyInjection;
using Npgsql;

namespace ControleAcessoVeiculos.IntegrationTests;

[Collection(IntegrationTestCollection.Name)]
public sealed class AccessExitDeadlineTests(ApiFactory factory)
{
    private const string ExtensionAudit = "Vehicle access exit deadline extended.";

    private static CancellationToken Ct => TestContext.Current.CancellationToken;

    [Theory]
    [InlineData(AccessCategoryNames.Visitor, 1, 1)]
    [InlineData(AccessCategoryNames.Student, 120, 120)]
    [InlineData(AccessCategoryNames.MotorcycleTaxi, 5, 5)]
    [InlineData(AccessCategoryNames.MotorcycleTaxi, null, null)]
    [InlineData(AccessCategoryNames.Visitor, null, null)]
    // Clients that do not know the field.
    [InlineData(AccessCategoryNames.MotorcycleTaxi, "absent", 10)]
    [InlineData(AccessCategoryNames.Visitor, "absent", null)]
    public async Task EntryStoresTheDeadlineCountedFromTheOfficialEntry(string category, object? sent, int? expected)
    {
        using var doorman = await TestSession.SignInAsync(factory, ProfileNames.Doorman);
        var entry = await EnterAsync(doorman.Client, category, sent);

        AssertDeadline(entry, expected);

        using var response = await doorman.Client.GetAsync("/access-records/open", Ct);
        var open = (await response.Content.ReadFromJsonAsync<List<VehicleAccessRecord>>(Ct))!.Single(item => item.Id == entry.Id);
        // Same instant that the entry returned, so the screen can send either one back.
        Assert.Equal(entry.ExitDeadlineAtUtc, open.ExitDeadlineAtUtc);
        var serverTime = DateTime.Parse(Assert.Single(response.Headers.GetValues("X-Server-Time")),
            CultureInfo.InvariantCulture, DateTimeStyles.RoundtripKind);
        Assert.Equal(DateTimeKind.Utc, serverTime.Kind);
        Assert.InRange(serverTime, entry.EntryAtUtc, DateTime.UtcNow.AddSeconds(1));

        using var audit = JsonDocument.Parse(Assert.Single(await AuditsAsync(entry.Id)).DadosNovos!);
        var audited = audit.RootElement.GetProperty("exitDeadlineAtUtc");
        Assert.Equal(entry.ExitDeadlineAtUtc, audited.ValueKind == JsonValueKind.Null ? null : audited.GetDateTime());
    }

    [Theory]
    [InlineData(0)]
    [InlineData(-5)]
    [InlineData(121)]
    public async Task MinutesOutsideTheLimitsAreRefusedInTheField(int minutes)
    {
        using var doorman = await TestSession.SignInAsync(factory, ProfileNames.Doorman);
        using var refused = await SendEntryAsync(doorman.Client, AccessCategoryNames.Visitor, minutes);
        Assert.Equal(HttpStatusCode.BadRequest, refused.StatusCode);
        Assert.Equal(["exitDeadlineMinutes"], await ErrorsAsync(refused));

        var entry = await EnterAsync(doorman.Client, AccessCategoryNames.Visitor, 10);
        using var extension = await ExtendAsync(doorman.Client, entry.Id, minutes, entry.ExitDeadlineAtUtc);
        Assert.Equal(HttpStatusCode.BadRequest, extension.StatusCode);
        Assert.Equal(["minutes"], await ErrorsAsync(extension));
        using var unseen = await ExtendAsync(doorman.Client, entry.Id, 5, null);
        Assert.Equal(HttpStatusCode.BadRequest, unseen.StatusCode);
        Assert.Equal(["expectedExitDeadlineAtUtc"], await ErrorsAsync(unseen));
        Assert.Equal(entry.ExitDeadlineAtUtc, (await FindAsync(entry.Id)).PrazoSaida);
    }

    [Theory]
    [InlineData(ProfileNames.Doorman)]
    [InlineData(ProfileNames.SecurityGuard)]
    public async Task ExtensionAddsToADeadlineThatHasNotPassed(string profile)
    {
        using var doorman = await TestSession.SignInAsync(factory, ProfileNames.Doorman);
        using var other = await TestSession.SignInAsync(factory, profile);
        var entry = await EnterAsync(doorman.Client, AccessCategoryNames.Visitor, 10);

        using var response = await ExtendAsync(other.Client, entry.Id, 15, entry.ExitDeadlineAtUtc);

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        var extended = (await response.Content.ReadFromJsonAsync<VehicleAccessRecord>(Ct))!;
        Assert.Equal(entry.ExitDeadlineAtUtc!.Value.AddMinutes(15), extended.ExitDeadlineAtUtc);
        Assert.Equal("Aberto", extended.Status);
        var audit = Assert.Single(await AuditsAsync(entry.Id), item => item.Detalhes == ExtensionAudit);
        Assert.Equal(TipoAcaoAuditoria.Alteracao, audit.TipoAcao);
        Assert.Equal(other.UserId, audit.UsuarioId);
        // Only the deadlines: the vehicle and the people stay in the access itself.
        Assert.Equal(entry.ExitDeadlineAtUtc, OnlyDeadline(audit.DadosAnteriores!));
        Assert.Equal(extended.ExitDeadlineAtUtc, OnlyDeadline(audit.DadosNovos!));

        // The screen that still shows the previous deadline has to look again.
        using var outdated = await ExtendAsync(doorman.Client, entry.Id, 5, entry.ExitDeadlineAtUtc);
        await AssertConflictAsync(outdated, "ExitDeadlineChanged");
    }

    [Fact]
    public async Task AnOverdueAccessStaysOpenAndTheExtensionCountsFromNow()
    {
        using var doorman = await TestSession.SignInAsync(factory, ProfileNames.Doorman);
        var entry = await EnterAsync(doorman.Client, AccessCategoryNames.MotorcycleTaxi, "absent");
        await MoveToThePastAsync(entry.Id);
        var overdue = await OpenAsync(doorman.Client, entry.Id);
        Assert.Equal("Aberto", overdue.Status);
        Assert.True(overdue.ExitDeadlineAtUtc < DateTime.UtcNow);

        var before = DateTime.UtcNow;
        using var response = await ExtendAsync(doorman.Client, entry.Id, 5, overdue.ExitDeadlineAtUtc);
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        var extended = (await response.Content.ReadFromJsonAsync<VehicleAccessRecord>(Ct))!;
        Assert.InRange(extended.ExitDeadlineAtUtc!.Value, before.AddMinutes(5).AddMilliseconds(-1), DateTime.UtcNow.AddMinutes(5));

        // An overdue vehicle leaves as any other.
        await MoveToThePastAsync(entry.Id);
        using var exit = await doorman.Client.PostAsync($"/access-records/{entry.Id}/exit", null, Ct);
        Assert.Equal(HttpStatusCode.OK, exit.StatusCode);
        Assert.Equal("Regular", (await exit.Content.ReadFromJsonAsync<VehicleAccessRecord>(Ct))!.ClosureType);
    }

    [Fact]
    public async Task OnlyAnOpenAccessWithADeadlineReceivesMoreTime()
    {
        using var doorman = await TestSession.SignInAsync(factory, ProfileNames.Doorman);
        var without = await EnterAsync(doorman.Client, AccessCategoryNames.Visitor, null);
        using var noDeadline = await ExtendAsync(doorman.Client, without.Id, 5, DateTime.UtcNow);
        await AssertConflictAsync(noDeadline, "AccessWithoutExitDeadline");

        var closed = await EnterAsync(doorman.Client, AccessCategoryNames.Visitor, 10);
        using var closure = await doorman.Client.PostAsJsonAsync($"/access-records/{closed.Id}/exceptional-closure",
            new { reason = "RegistroDeSaidaOmitido", observation = "Saída fictícia conferida depois." }, Ct);
        Assert.Equal(HttpStatusCode.OK, closure.StatusCode);
        using var afterClosure = await ExtendAsync(doorman.Client, closed.Id, 5, closed.ExitDeadlineAtUtc);
        await AssertConflictAsync(afterClosure, "AccessClosed");

        using var missing = await ExtendAsync(doorman.Client, int.MaxValue, 5, DateTime.UtcNow);
        Assert.Equal(HttpStatusCode.NotFound, missing.StatusCode);
    }

    [Theory]
    [InlineData(ProfileNames.TransportationDepartment)]
    [InlineData(ProfileNames.Administrator)]
    public async Task OtherProfilesSeeTheDeadlineButCannotExtendIt(string profile)
    {
        using var doorman = await TestSession.SignInAsync(factory, ProfileNames.Doorman);
        using var other = await TestSession.SignInAsync(factory, profile);
        var entry = await EnterAsync(doorman.Client, AccessCategoryNames.Visitor, 10);

        Assert.Equal(entry.ExitDeadlineAtUtc, (await OpenAsync(other.Client, entry.Id)).ExitDeadlineAtUtc);
        using var denied = await ExtendAsync(other.Client, entry.Id, 5, entry.ExitDeadlineAtUtc);
        Assert.Equal(HttpStatusCode.Forbidden, denied.StatusCode);
        using var anonymousClient = factory.CreateClient();
        using var anonymous = await ExtendAsync(anonymousClient, entry.Id, 5, entry.ExitDeadlineAtUtc);
        Assert.Equal(HttpStatusCode.Unauthorized, anonymous.StatusCode);

        Assert.Equal(entry.ExitDeadlineAtUtc, (await FindAsync(entry.Id)).PrazoSaida);
        Assert.Single(await AuditsAsync(entry.Id));
    }

    [Fact]
    public async Task CorrectionKeepsTheDeadlineAndNeverCreatesOne()
    {
        using var doorman = await TestSession.SignInAsync(factory, ProfileNames.Doorman);
        var taxi = await EnterAsync(doorman.Client, AccessCategoryNames.MotorcycleTaxi, "absent");
        var visitor = await EnterAsync(doorman.Client, AccessCategoryNames.Visitor, null);

        Assert.Equal(taxi.ExitDeadlineAtUtc, (await CorrectAsync(taxi.Id, AccessCategoryNames.Visitor)).ExitDeadlineAtUtc);
        Assert.Null((await CorrectAsync(visitor.Id, AccessCategoryNames.MotorcycleTaxi)).ExitDeadlineAtUtc);

        async Task<VehicleAccessRecord> CorrectAsync(int id, string category)
        {
            using var response = await doorman.Client.PutAsJsonAsync($"/access-records/{id}/correction", new
            {
                objective = "Objetivo fictício corrigido",
                categoryName = category,
                justification = "Correção fictícia da categoria."
            }, Ct);
            Assert.Equal(HttpStatusCode.OK, response.StatusCode);
            return (await response.Content.ReadFromJsonAsync<VehicleAccessRecord>(Ct))!;
        }
    }

    [Theory]
    [InlineData(true, false)]
    [InlineData(false, false)]
    [InlineData(true, true)]
    [InlineData(false, true)]
    public async Task ExtensionAndClosureWaitForEachOther(bool exitFirst, bool exceptional)
    {
        using var doorman = await TestSession.SignInAsync(factory, ProfileNames.Doorman);
        using var guard = await TestSession.SignInAsync(factory, ProfileNames.SecurityGuard);
        var entry = await EnterAsync(doorman.Client, AccessCategoryNames.Visitor, 10);
        Task<HttpResponseMessage> Exit() => exceptional
            ? doorman.Client.PostAsJsonAsync($"/access-records/{entry.Id}/exceptional-closure",
                new { reason = "RegistroDeSaidaOmitido", observation = "Saída fictícia conferida depois." }, Ct)
            : doorman.Client.PostAsync($"/access-records/{entry.Id}/exit", null, Ct);
        Task<HttpResponseMessage> Extend() => ExtendAsync(guard.Client, entry.Id, 5, entry.ExitDeadlineAtUtc);

        var responses = await InOrderAsync(entry.Id, exitFirst ? [Exit, Extend] : [Extend, Exit]);

        using var exit = responses[exitFirst ? 0 : 1];
        using var extension = responses[exitFirst ? 1 : 0];
        Assert.Equal(HttpStatusCode.OK, exit.StatusCode);
        if (exitFirst) await AssertConflictAsync(extension, "AccessClosed");
        else Assert.Equal(HttpStatusCode.OK, extension.StatusCode);
        var stored = await FindAsync(entry.Id);
        Assert.Equal(StatusRegistroAcesso.Encerrado, stored.Status);
        Assert.Equal(exceptional ? TipoEncerramentoAcesso.Excepcional : TipoEncerramentoAcesso.Regular, stored.TipoEncerramento);
        Assert.Equal(entry.ExitDeadlineAtUtc!.Value.AddMinutes(exitFirst ? 0 : 5), stored.PrazoSaida);
        Assert.Equal(doorman.UserId, stored.EncerradoPorId);
        Assert.Equal(exitFirst ? 0 : 1, (await AuditsAsync(entry.Id)).Count(item => item.Detalhes == ExtensionAudit));
    }

    [Fact]
    public async Task OnlyOneOfTwoSimultaneousExtensionsIsAccepted()
    {
        using var doorman = await TestSession.SignInAsync(factory, ProfileNames.Doorman);
        using var guard = await TestSession.SignInAsync(factory, ProfileNames.SecurityGuard);
        var entry = await EnterAsync(doorman.Client, AccessCategoryNames.Visitor, 10);

        var responses = await InOrderAsync(entry.Id,
            [() => ExtendAsync(doorman.Client, entry.Id, 5, entry.ExitDeadlineAtUtc),
             () => ExtendAsync(guard.Client, entry.Id, 30, entry.ExitDeadlineAtUtc)]);

        using var first = responses[0];
        using var second = responses[1];
        Assert.Equal(HttpStatusCode.OK, first.StatusCode);
        await AssertConflictAsync(second, "ExitDeadlineChanged");
        Assert.Equal(entry.ExitDeadlineAtUtc!.Value.AddMinutes(5), (await FindAsync(entry.Id)).PrazoSaida);
        Assert.Equal(doorman.UserId, Assert.Single(await AuditsAsync(entry.Id), item => item.Detalhes == ExtensionAudit).UsuarioId);
    }

    [Fact]
    public async Task AuditFailureRollsBackTheExtension()
    {
        using var doorman = await TestSession.SignInAsync(factory, ProfileNames.Doorman);
        var entry = await EnterAsync(doorman.Client, AccessCategoryNames.Visitor, 10);
        await ExecuteAsync(
            """
            CREATE FUNCTION dbo.reject_extension_audit() RETURNS trigger AS $$
            BEGIN RAISE EXCEPTION 'forced integration test audit failure'; END; $$ LANGUAGE plpgsql;
            CREATE TRIGGER reject_extension_audit BEFORE INSERT ON dbo.auditorias
            FOR EACH ROW EXECUTE FUNCTION dbo.reject_extension_audit();
            """);
        try
        {
            using var response = await ExtendAsync(doorman.Client, entry.Id, 5, entry.ExitDeadlineAtUtc);
            Assert.Equal(HttpStatusCode.InternalServerError, response.StatusCode);
        }
        finally
        {
            await ExecuteAsync(
                "DROP TRIGGER reject_extension_audit ON dbo.auditorias; DROP FUNCTION dbo.reject_extension_audit();");
        }

        Assert.Equal(entry.ExitDeadlineAtUtc, (await FindAsync(entry.Id)).PrazoSaida);
    }

    [Fact]
    public async Task UpgradeKeepsTheWarningOfOpenMotorcycleTaxisAndCanBeReverted()
    {
        using var scope = factory.Services.CreateScope();
        var source = scope.ServiceProvider.GetRequiredService<ControleAcessoVeiculosDbContext>();
        var connection = new NpgsqlConnectionStringBuilder(source.Database.GetConnectionString());
        var ownedName = "cav_exit_deadline_migration_" + Guid.NewGuid().ToString("N");
        connection.Database = "postgres";
        await using var admin = new NpgsqlConnection(connection.ConnectionString);
        await admin.OpenAsync(Ct);
        await using (var create = new NpgsqlCommand($"CREATE DATABASE {ownedName}", admin)) await create.ExecuteNonQueryAsync(Ct);
        try
        {
            connection.Database = ownedName;
            await using var db = new ControleAcessoVeiculosDbContext(
                new DbContextOptionsBuilder<ControleAcessoVeiculosDbContext>().UseNpgsql(connection.ConnectionString).Options);
            Assert.False(db.Database.HasPendingModelChanges());
            var migrations = db.Database.GetMigrations().ToArray();
            var index = Array.FindIndex(migrations, id => id.EndsWith("_AddAccessExitDeadline", StringComparison.Ordinal));
            Assert.True(index > 0);
            var migrator = db.GetService<IMigrator>();
            await migrator.MigrateAsync(migrations[index - 1], Ct);

            var entryAt = new DateTime(2026, 12, 27, 10, 0, 0, DateTimeKind.Utc).AddTicks(1_234_560);
            var profile = new Perfil("Perfil fictício de migration");
            var personId = await LegacyPersonSeed.InsertAsync(db, "Pessoa fictícia de migration", Ct);
            var taxi = new CategoriaAcesso(AccessCategoryNames.MotorcycleTaxi);
            var visitor = new CategoriaAcesso(AccessCategoryNames.Visitor);
            var vehicles = new[] { "ABC1D21", "ABC1D22", "ABC1D23", "ABC1D24", "ABC1D25" }
                .Select(plate => new Veiculo(plate, "Motocicleta", null, false)).ToArray();
            db.AddRange(profile, taxi, visitor);
            db.AddRange(vehicles);
            await db.SaveChangesAsync(Ct);
            var user = new Usuario("deadline-migration@example.test", "fictitious-hash", personId, profile.Id);
            db.Usuarios.Add(user);
            await db.SaveChangesAsync(Ct);
            Task<int> AddAsync(int vehicle, CategoriaAcesso category) => LegacyAccessSeed.AddOpenAsync(
                db, vehicles[vehicle].Id, personId, category.Id, entryAt, user.Id, Ct);
            var openTaxi = await AddAsync(0, taxi);
            var closedTaxi = await AddAsync(1, taxi);
            var openVisitor = await AddAsync(2, visitor);
            var paperTaxi = await AddAsync(3, taxi);
            await db.Database.ExecuteSqlAsync(
                $"""
                UPDATE dbo.registros_acesso SET status = 'Encerrado', tipo_encerramento = 'Regular',
                    data_hora_saida = data_hora_entrada, atualizado_por_id = criado_por_id
                WHERE id = {closedTaxi}
                """, Ct);
            var incident = new IncidenteContingencia(Guid.NewGuid(), "Folha fictícia", entryAt.AddHours(-1),
                entryAt.AddHours(1), user.Id, entryAt.AddHours(2));
            db.IncidentesContingencia.Add(incident);
            await db.SaveChangesAsync(Ct);
            await db.Database.ExecuteSqlAsync(
                $"""
                INSERT INTO dbo.reconciliacoes_contingencia (registro_acesso_id, incidente_id, numero_linha, chave_intencao,
                    assinatura_intencao, referencia_autor_papel, digitado_por_id, entrada_observada_utc, digitado_em_utc,
                    justificativa, status)
                VALUES ({paperTaxi}, {incident.ChaveIncidente}, 1, {Guid.NewGuid()}, {new string('a', 64)}, 'Autor fictício',
                    {user.Id}, {entryAt}, {entryAt.AddHours(3)}, 'Transcrição da folha fictícia.', 'Pendente')
                """, Ct);
            var before = await RowsAsync(db);

            await migrator.MigrateAsync(migrations[index], Ct);
            Assert.Equal(before, await RowsAsync(db));
            await AssertOnlyTheOpenTaxiHasADeadlineAsync();
            // The previous version keeps writing without knowing the column.
            await AddAsync(4, visitor);
            await db.Database.ExecuteSqlAsync(
                $"""
                UPDATE dbo.registros_acesso SET status = 'Encerrado', tipo_encerramento = 'Regular',
                    data_hora_saida = data_hora_entrada, atualizado_por_id = criado_por_id
                WHERE veiculo_id = {vehicles[4].Id}
                """, Ct);
            var refused = await Assert.ThrowsAsync<PostgresException>(() => db.Database.ExecuteSqlAsync(
                $"UPDATE dbo.registros_acesso SET prazo_saida = data_hora_entrada WHERE id = {openVisitor}", Ct));
            Assert.Equal("ck_registros_acesso_prazo_saida", refused.ConstraintName);

            before = await RowsAsync(db);
            await migrator.MigrateAsync(migrations[index - 1], Ct);
            Assert.Equal(before, await RowsAsync(db));
            Assert.DoesNotContain("prazo_saida", (await db.Database.SqlQuery<string>(
                $"""
                SELECT column_name::text AS "Value" FROM information_schema.columns
                WHERE table_schema = 'dbo' AND table_name = 'registros_acesso'
                """).ToListAsync(Ct)));

            await migrator.MigrateAsync(migrations[index], Ct);
            await AssertOnlyTheOpenTaxiHasADeadlineAsync();

            async Task AssertOnlyTheOpenTaxiHasADeadlineAsync()
            {
                var record = Assert.Single(await db.RegistrosAcesso.AsNoTracking()
                    .Where(item => item.PrazoSaida != null).ToListAsync(Ct));
                Assert.Equal(openTaxi, record.Id);
                Assert.Equal(new DateTime(2026, 12, 27, 10, 10, 0, 123, DateTimeKind.Utc), record.PrazoSaida);
            }
        }
        finally
        {
            Assert.StartsWith("cav_exit_deadline_migration_", ownedName);
            await using var ownedPool = new NpgsqlConnection(connection.ConnectionString);
            NpgsqlConnection.ClearPool(ownedPool);
            await using var drop = new NpgsqlCommand($"DROP DATABASE {ownedName} WITH (FORCE)", admin);
            await drop.ExecuteNonQueryAsync(CancellationToken.None);
        }
    }

    private static Task<List<string>> RowsAsync(ControleAcessoVeiculosDbContext db) =>
        db.Database.SqlQuery<string>(
            $"""
            SELECT (to_jsonb(access) - 'prazo_saida')::text AS "Value" FROM dbo.registros_acesso access ORDER BY id
            """).ToListAsync(Ct);

    /// <summary>Holds the row until each request waits for it, so the order of arrival is certain.</summary>
    private async Task<HttpResponseMessage[]> InOrderAsync(int accessId, Func<Task<HttpResponseMessage>>[] requests)
    {
        using var scope = factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<ControleAcessoVeiculosDbContext>();
        await using var holder = await db.Database.BeginTransactionAsync(Ct);
        await db.Database.ExecuteSqlAsync($"SELECT 1 FROM dbo.registros_acesso WHERE id = {accessId} FOR UPDATE", Ct);
        var running = new List<Task<HttpResponseMessage>>();
        foreach (var request in requests)
        {
            running.Add(request());
            var deadline = DateTime.UtcNow.AddSeconds(20);
            while (await WaitingAsync(db) < running.Count)
            {
                Assert.True(DateTime.UtcNow < deadline, "The request did not wait for the row.");
                await Task.Delay(20, Ct);
            }
        }

        await holder.CommitAsync(Ct);
        return await Task.WhenAll(running);
    }

    private static async Task<int> WaitingAsync(ControleAcessoVeiculosDbContext db)
    {
        // Inside a transaction the activity is a snapshot, which has to be renewed.
        await db.Database.ExecuteSqlAsync($"SELECT pg_stat_clear_snapshot()", Ct);
        return (await db.Database.SqlQuery<int>(
            $"""
            SELECT count(*)::int AS "Value" FROM pg_stat_activity
            WHERE datname = current_database() AND wait_event_type = 'Lock'
            """).ToListAsync(Ct)).Single();
    }

    private static Task<HttpResponseMessage> SendEntryAsync(HttpClient client, string category, object? minutes)
    {
        var body = new Dictionary<string, object?>
        {
            ["driverName"] = "Condutor Fictício",
            ["plate"] = TestPlate.From(Guid.NewGuid().ToString("N")),
            ["objective"] = "Embarque ou desembarque",
            ["categoryName"] = category
        };
        if (minutes is not "absent") body["exitDeadlineMinutes"] = minutes;
        return client.PostAsJsonAsync("/access-records/entries", body, Ct);
    }

    private static async Task<VehicleAccessRecord> EnterAsync(HttpClient client, string category, object? minutes)
    {
        using var response = await SendEntryAsync(client, category, minutes);
        Assert.Equal(HttpStatusCode.Created, response.StatusCode);
        return (await response.Content.ReadFromJsonAsync<VehicleAccessRecord>(Ct))!;
    }

    private static Task<HttpResponseMessage> ExtendAsync(HttpClient client, int id, int minutes, DateTime? expected) =>
        client.PostAsJsonAsync($"/access-records/{id}/exit-deadline/extension",
            new { minutes, expectedExitDeadlineAtUtc = expected }, Ct);

    private static async Task<VehicleAccessRecord> OpenAsync(HttpClient client, int id) =>
        (await client.GetFromJsonAsync<List<VehicleAccessRecord>>("/access-records/open", Ct))!.Single(item => item.Id == id);

    private static void AssertDeadline(VehicleAccessRecord entry, int? minutes)
    {
        if (minutes is null)
        {
            Assert.Null(entry.ExitDeadlineAtUtc);
            return;
        }

        var exact = entry.EntryAtUtc.AddMinutes(minutes.Value);
        Assert.InRange(entry.ExitDeadlineAtUtc!.Value, exact.AddMilliseconds(-1), exact);
    }

    private static async Task<string[]> ErrorsAsync(HttpResponseMessage response)
    {
        using var body = JsonDocument.Parse(await response.Content.ReadAsStringAsync(Ct));
        return [.. body.RootElement.GetProperty("errors").EnumerateObject().Select(item => item.Name)];
    }

    private static async Task AssertConflictAsync(HttpResponseMessage response, string code)
    {
        Assert.Equal(HttpStatusCode.Conflict, response.StatusCode);
        using var body = JsonDocument.Parse(await response.Content.ReadAsStringAsync(Ct));
        Assert.Equal(code, body.RootElement.GetProperty("code").GetString());
        Assert.False(string.IsNullOrWhiteSpace(body.RootElement.GetProperty("message").GetString()));
    }

    private static DateTime OnlyDeadline(string json)
    {
        using var state = JsonDocument.Parse(json);
        var field = Assert.Single(state.RootElement.EnumerateObject());
        Assert.Equal("exitDeadlineAtUtc", field.Name);
        return field.Value.GetDateTime();
    }

    private async Task<RegistroAcesso> FindAsync(int id)
    {
        using var scope = factory.Services.CreateScope();
        return await scope.ServiceProvider.GetRequiredService<ControleAcessoVeiculosDbContext>()
            .RegistrosAcesso.AsNoTracking().SingleAsync(item => item.Id == id, Ct);
    }

    private async Task<List<Auditoria>> AuditsAsync(int id)
    {
        using var scope = factory.Services.CreateScope();
        return await scope.ServiceProvider.GetRequiredService<ControleAcessoVeiculosDbContext>().Auditorias.AsNoTracking()
            .Where(item => item.Entidade == nameof(RegistroAcesso) && item.RegistroId == id).ToListAsync(Ct);
    }

    private Task MoveToThePastAsync(int id) => ExecuteAsync(
        "UPDATE dbo.registros_acesso SET data_hora_entrada = data_hora_entrada - interval '3 hours', " +
        $"prazo_saida = prazo_saida - interval '3 hours' WHERE id = {id.ToString(CultureInfo.InvariantCulture)}");

    private async Task ExecuteAsync(string sql)
    {
        using var scope = factory.Services.CreateScope();
        await scope.ServiceProvider.GetRequiredService<ControleAcessoVeiculosDbContext>()
            .Database.ExecuteSqlRawAsync(sql, Ct);
    }
}
