using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using ControleAcessoVeiculos.Application.AccessRecords;
using ControleAcessoVeiculos.Application.Authorization;
using ControleAcessoVeiculos.Domain.Entities;
using ControleAcessoVeiculos.Infrastructure.Data;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;

namespace ControleAcessoVeiculos.IntegrationTests;

/// <summary>Conflict causes that the tests of each feature do not reach.</summary>
[Collection(IntegrationTestCollection.Name)]
public sealed class ConflictCodeTests(ApiFactory factory)
{
    private const string Reason = "Motivo fictício para o teste.";

    private static CancellationToken Ct => TestContext.Current.CancellationToken;

    [Theory]
    [InlineData("vehicle")]
    [InlineData("person")]
    [InlineData("category")]
    public async Task EntryWithInactiveDataHasOneCodeThatDoesNotTellWhichOne(string inactive)
    {
        using var gate = await TestSession.SignInAsync(factory, ProfileNames.Doorman);
        using var scope = factory.Services.CreateScope();
        var db = Db(scope);
        var plate = NewPlate();
        var document = Guid.NewGuid().ToString("N")[..12].ToUpperInvariant();
        (await PostEntryAsync(gate, plate, document)).EnsureSuccessStatusCode();
        var access = await db.RegistrosAcesso.AsNoTracking().OrderByDescending(item => item.Id).FirstAsync(Ct);
        (await gate.Client.PostAsync($"/access-records/{access.Id}/exit", null, Ct)).EnsureSuccessStatusCode();

        await SetActiveAsync(db, inactive, access, false);
        try
        {
            var response = await PostEntryAsync(gate, plate, document);

            await ConflictAssert.HasCodeAsync(response, "entry_data_inactive");
            var text = await response.Content.ReadAsStringAsync(Ct);
            Assert.DoesNotContain(plate, text, StringComparison.OrdinalIgnoreCase);
            Assert.DoesNotContain(document, text, StringComparison.OrdinalIgnoreCase);
        }
        finally
        {
            await SetActiveAsync(db, inactive, access, true);
        }
    }

    [Fact]
    public async Task EntryThatLosesTheRaceForANewPlateHasItsOwnCode()
    {
        using var gate = await TestSession.SignInAsync(factory, ProfileNames.Doorman);
        using var scope = factory.Services.CreateScope();
        var db = Db(scope);
        var plate = NewPlate();
        await using var transaction = await db.Database.BeginTransactionAsync(Ct);
        db.Add(new Veiculo(plate, null, null, false));
        await db.SaveChangesAsync(Ct);

        var request = PostEntryAsync(gate, plate);
        await WaitUntilBlockedAsync(db, request);
        await transaction.CommitAsync(Ct);

        await ConflictAssert.HasCodeAsync(await request, "entry_concurrent_conflict");
    }

    [Fact]
    public async Task CorrectionTellsAnInactiveCategoryFromAConcurrentChange()
    {
        using var gate = await TestSession.SignInAsync(factory, ProfileNames.Doorman);
        using var scope = factory.Services.CreateScope();
        var db = Db(scope);
        (await PostEntryAsync(gate, NewPlate())).EnsureSuccessStatusCode();
        var access = await db.RegistrosAcesso.AsNoTracking().OrderByDescending(item => item.Id).FirstAsync(Ct);

        await SetActiveAsync(db, "category", access, false);
        try
        {
            await ConflictAssert.HasCodeAsync(await CorrectAsync(), "access_category_inactive");
        }
        finally
        {
            await SetActiveAsync(db, "category", access, true);
        }

        await using (await RejectInsertsAsync("auditorias", "unique_violation"))
        {
            await ConflictAssert.HasCodeAsync(await CorrectAsync(), "access_correction_concurrent_conflict");
        }

        Task<HttpResponseMessage> CorrectAsync() =>
            gate.Client.PutAsJsonAsync($"/access-records/{access.Id}/correction", new
            {
                objective = "Objetivo corrigido",
                categoryName = AccessCategoryNames.Visitor,
                justification = Reason
            }, Ct);
    }

    [Fact]
    public async Task EventRefusedByTheDatabaseHasACodeOnCreationAndUpdate()
    {
        using var manager = await TestSession.SignInAsync(factory, ProfileNames.TransportationDepartment);
        var creation = await manager.Client.PostAsJsonAsync("/event-authorizations", EventPayload("Van"), Ct);
        creation.EnsureSuccessStatusCode();
        using var body = JsonDocument.Parse(await creation.Content.ReadAsStringAsync(Ct));
        var id = body.RootElement.GetProperty("id").GetInt32();

        await using var rejection = await RejectInsertsAsync("autorizacoes_veiculos_eventos", "check_violation");

        await ConflictAssert.HasCodeAsync(
            await manager.Client.PostAsJsonAsync("/event-authorizations", EventPayload("Van"), Ct),
            "event_authorization_conflict");
        await ConflictAssert.HasCodeAsync(
            await manager.Client.PutAsJsonAsync($"/event-authorizations/{id}", EventPayload("Van", "Ônibus"), Ct),
            "event_authorization_conflict");
    }

    [Fact]
    public async Task DriverAuthorizationTellsAnInactivePersonFromAConcurrentRegistration()
    {
        using var manager = await TestSession.SignInAsync(factory, ProfileNames.TransportationDepartment);
        using var scope = factory.Services.CreateScope();
        var db = Db(scope);
        var document = Guid.NewGuid().ToString("N")[..12].ToUpperInvariant();
        var person = new Pessoa($"Pessoa fictícia {Guid.NewGuid():N}", "ID", document);
        await using (var transaction = await db.Database.BeginTransactionAsync(Ct))
        {
            db.Add(person);
            await db.SaveChangesAsync(Ct);

            var request = AuthorizeAsync();
            await WaitUntilBlockedAsync(db, request);
            await transaction.CommitAsync(Ct);

            await ConflictAssert.HasCodeAsync(await request, "institutional_driver_concurrent_conflict");
        }

        await db.Pessoas.Where(item => item.Id == person.Id)
            .ExecuteUpdateAsync(item => item.SetProperty(value => value.Ativo, false), Ct);

        var refused = await AuthorizeAsync();

        await ConflictAssert.HasCodeAsync(refused, "institutional_driver_person_inactive");
        Assert.DoesNotContain(document, await refused.Content.ReadAsStringAsync(Ct), StringComparison.OrdinalIgnoreCase);

        Task<HttpResponseMessage> AuthorizeAsync() =>
            manager.Client.PostAsJsonAsync("/institutional-drivers", new
            {
                name = $"Motorista {Guid.NewGuid():N}",
                documentType = "ID",
                documentNumber = document
            }, Ct);
    }

    [Fact]
    public async Task AccountCreationCodeDoesNotTellThatTheEmailExists()
    {
        using var administrator = await TestSession.SignInAsync(factory, ProfileNames.Administrator);
        var request = new
        {
            name = "Pessoa fictícia",
            email = $"conflict-{Guid.NewGuid():N}@example.test",
            profileName = ProfileNames.Doorman
        };
        (await administrator.Client.PostAsJsonAsync("/users", request, Ct)).EnsureSuccessStatusCode();

        await ConflictAssert.HasCodeAsync(
            await administrator.Client.PostAsJsonAsync("/users", request, Ct), "account_creation_conflict");
    }

    [Fact]
    public async Task AccountStateAndProfileConflictsHaveOneCodePerCause()
    {
        using var administrator = await TestSession.SignInAsync(factory, ProfileNames.Administrator);
        using var target = await TestSession.SignInAsync(factory, ProfileNames.Doorman);
        using var scope = factory.Services.CreateScope();
        var db = Db(scope);
        var client = administrator.Client;

        await ConflictAssert.HasCodeAsync(
            await client.PostAsync($"/users/{target.UserId}/reactivation", null, Ct), "account_already_active");
        await ConflictAssert.HasCodeAsync(
            await ChangeProfileAsync(client, target.UserId, ProfileNames.Doorman), "account_profile_unchanged");
        await ConflictAssert.HasCodeAsync(
            await ChangeProfileAsync(client, administrator.UserId, ProfileNames.Doorman), "account_own_profile_change");

        var changed = await SetProfileActiveAsync(false);
        try
        {
            await ConflictAssert.HasCodeAsync(
                await ChangeProfileAsync(client, target.UserId, ProfileNames.SecurityGuard),
                "account_profile_unavailable");
        }
        finally
        {
            if (changed > 0) await SetProfileActiveAsync(true);
        }

        (await client.DeleteAsync($"/users/{target.UserId}", Ct)).EnsureSuccessStatusCode();
        await ConflictAssert.HasCodeAsync(
            await client.DeleteAsync($"/users/{target.UserId}", Ct), "account_already_inactive");
        await ConflictAssert.HasCodeAsync(
            await ChangeProfileAsync(client, target.UserId, ProfileNames.SecurityGuard), "account_inactive");
        await ConflictAssert.HasCodeAsync(
            await client.PostAsJsonAsync($"/users/{target.UserId}/temporary-credential",
                new { reason = "Esquecimento" }, Ct),
            "account_inactive");

        Task<int> SetProfileActiveAsync(bool active) =>
            db.Perfis.Where(item => item.Nome == ProfileNames.SecurityGuard && item.Ativo != active)
                .ExecuteUpdateAsync(item => item.SetProperty(value => value.Ativo, active), Ct);
    }

    // The other administrators leave while the request waits, so the target becomes the last one.
    [Theory]
    [InlineData(true)]
    [InlineData(false)]
    public async Task LastAdministratorHasTheSameCodeInDeactivationAndProfileChange(bool deactivation)
    {
        using var actor = await TestSession.SignInAsync(factory, ProfileNames.Administrator);
        using var target = await TestSession.SignInAsync(factory, ProfileNames.Administrator);
        using var scope = factory.Services.CreateScope();
        var db = Db(scope);
        var others = await db.Usuarios
            .Where(user => user.Ativo && user.Id != target.UserId &&
                db.Perfis.Any(profile => profile.Id == user.PerfilId && profile.Nome == ProfileNames.Administrator))
            .Select(user => user.Id)
            .ToListAsync(Ct);

        try
        {
            await using var transaction = await db.Database.BeginTransactionAsync(Ct);
            await db.Database.ExecuteSqlRawAsync("SELECT pg_advisory_xact_lock(73000173)", Ct);
            var request = deactivation
                ? actor.Client.DeleteAsync($"/users/{target.UserId}", Ct)
                : ChangeProfileAsync(actor.Client, target.UserId, ProfileNames.Doorman);
            await WaitUntilBlockedAsync(db, request);
            await SetUsersActiveAsync(false);
            await transaction.CommitAsync(Ct);

            await ConflictAssert.HasCodeAsync(await request, "last_administrator");
        }
        finally
        {
            await SetUsersActiveAsync(true);
        }

        Task<int> SetUsersActiveAsync(bool active) =>
            db.Usuarios.Where(user => others.Contains(user.Id))
                .ExecuteUpdateAsync(item => item.SetProperty(value => value.Ativo, active), CancellationToken.None);
    }

    private static ControleAcessoVeiculosDbContext Db(IServiceScope scope) =>
        scope.ServiceProvider.GetRequiredService<ControleAcessoVeiculosDbContext>();

    private static string NewPlate() => TestPlate.From(Guid.NewGuid().ToString("N"));

    private static Task<HttpResponseMessage> PostEntryAsync(
        TestSession session, string plate, string? document = null) =>
        session.Client.PostAsJsonAsync("/access-records/entries", new
        {
            driverName = "Condutor fictício",
            plate,
            objective = "Visita fictícia",
            categoryName = AccessCategoryNames.Visitor,
            documentType = document is null ? null : "ID",
            documentNumber = document
        }, Ct);

    private static Task<HttpResponseMessage> ChangeProfileAsync(HttpClient client, int userId, string profileName) =>
        client.PutAsJsonAsync($"/users/{userId}/profile", new { profileName, reason = Reason }, Ct);

    private static object EventPayload(params string[] vehicleTypes) => new
    {
        name = $"Evento {Guid.NewGuid():N}",
        responsible = "Responsável fictício",
        responsibleEmail = "responsavel@example.test",
        startsAtUtc = DateTime.UtcNow.AddHours(1),
        endsAtUtc = DateTime.UtcNow.AddHours(3),
        area = "Área fictícia",
        overnightAllowed = false,
        parkingLocation = "Interno",
        vehicleRules = vehicleTypes.Select(vehicleType => new { vehicleType, quantity = 1 })
    };

    private static Task<int> SetActiveAsync(
        ControleAcessoVeiculosDbContext db, string target, RegistroAcesso access, bool active) => target switch
        {
            "vehicle" => db.Veiculos.Where(item => item.Id == access.VeiculoId)
                .ExecuteUpdateAsync(item => item.SetProperty(value => value.Ativo, active), Ct),
            "person" => db.Pessoas.Where(item => item.Id == access.PessoaId)
                .ExecuteUpdateAsync(item => item.SetProperty(value => value.Ativo, active), Ct),
            _ => db.CategoriasAcesso.Where(item => item.Id == access.CategoriaAcessoId)
                .ExecuteUpdateAsync(item => item.SetProperty(value => value.Ativo, active), Ct)
        };

    private static async Task WaitUntilBlockedAsync(ControleAcessoVeiculosDbContext db, Task request)
    {
        using var timeout = CancellationTokenSource.CreateLinkedTokenSource(Ct);
        timeout.CancelAfter(TimeSpan.FromSeconds(30));
        while (!await db.Database
            .SqlQuery<bool>($"SELECT EXISTS (SELECT 1 FROM pg_locks WHERE NOT granted AND pg_backend_pid() = ANY (pg_blocking_pids(pid))) AS \"Value\"")
            .SingleAsync(timeout.Token))
        {
            Assert.False(request.IsCompleted, "The request must wait for the competing operation.");
            await Task.Delay(20, timeout.Token);
        }
    }

    private async Task<InsertRejection> RejectInsertsAsync(string table, string condition)
    {
        var rejection = new InsertRejection(factory, table);
        await rejection.ExecuteAsync($"""
            CREATE OR REPLACE FUNCTION dbo.reject_conflict_code_test() RETURNS trigger AS $function$
            BEGIN
                RAISE EXCEPTION USING ERRCODE = '{condition}', MESSAGE = 'forced integration test conflict';
            END;
            $function$ LANGUAGE plpgsql;
            CREATE TRIGGER reject_conflict_code_test BEFORE INSERT ON dbo.{table}
            FOR EACH ROW EXECUTE FUNCTION dbo.reject_conflict_code_test();
            """);
        return rejection;
    }

    private sealed class InsertRejection(ApiFactory factory, string table) : IAsyncDisposable
    {
        public async Task ExecuteAsync(string sql)
        {
            using var scope = factory.Services.CreateScope();
            await Db(scope).Database.ExecuteSqlRawAsync(sql, CancellationToken.None);
        }

        public async ValueTask DisposeAsync() => await ExecuteAsync($"""
            DROP TRIGGER IF EXISTS reject_conflict_code_test ON dbo.{table};
            DROP FUNCTION IF EXISTS dbo.reject_conflict_code_test();
            """);
    }
}
