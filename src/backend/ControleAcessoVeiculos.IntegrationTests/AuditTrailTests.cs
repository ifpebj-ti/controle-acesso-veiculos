using System.Data.Common;
using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text;
using System.Text.Json;
using ControleAcessoVeiculos.Application.Auditing;
using ControleAcessoVeiculos.Application.Authentication;
using ControleAcessoVeiculos.Application.Authorization;
using ControleAcessoVeiculos.Domain.Entities;
using ControleAcessoVeiculos.Domain.Enums;
using ControleAcessoVeiculos.Infrastructure.Auditing;
using ControleAcessoVeiculos.Infrastructure.Data;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Diagnostics;
using Microsoft.Extensions.DependencyInjection;

namespace ControleAcessoVeiculos.IntegrationTests;

[Collection(IntegrationTestCollection.Name)]
public sealed class AuditTrailTests(ApiFactory factory)
{
    private const string Password = "Test-only-password-123!";

    [Fact]
    public async Task NullCharacterInEntityReturnsFieldValidation()
    {
        var administrator = await CreateUserAsync(ProfileNames.Administrator);
        using var client = factory.CreateClient();
        await AuthenticateClientAsync(client, administrator.Email);
        using var response = await client.GetAsync("/audits?entity=Usuario%00", TestContext.Current.CancellationToken);
        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        using var body = JsonDocument.Parse(await response.Content.ReadAsStringAsync(TestContext.Current.CancellationToken));
        Assert.True(body.RootElement.GetProperty("errors").TryGetProperty("entity", out _));
    }

    [Fact]
    public async Task AdministratorCanFilterSystemEventsAndReadStructuredState()
    {
        var administrator = await CreateUserAsync(ProfileNames.Administrator);
        using var client = factory.CreateClient();
        await AuthenticateClientAsync(client, administrator.Email);
        var entity = $"AuditQuery{Guid.NewGuid():N}";
        var now = DateTime.UtcNow;

        await AddAuditAsync(new Auditoria(
            now.AddMinutes(-2),
            TipoAcaoAuditoria.Inclusao,
            entity,
            1,
            administrator.Id,
            dadosNovos: """{"active":true}""",
            detalhes: "human test event"));
        await AddAuditAsync(new Auditoria(
            now.AddMinutes(-1),
            TipoAcaoAuditoria.Alteracao,
            entity,
            2,
            null,
            dadosAnteriores: """{"active":false}""",
            dadosNovos: """{"active":true}""",
            detalhes: "system test event"));

        var response = await client.GetAsync($"/audits?entity={entity}&systemOnly=true&page=1&pageSize=10", TestContext.Current.CancellationToken);
        var json = await response.Content.ReadAsStringAsync(TestContext.Current.CancellationToken);
        using var document = JsonDocument.Parse(json);

        response.EnsureSuccessStatusCode();
        Assert.Equal(1, document.RootElement.GetProperty("totalCount").GetInt32());
        var audit = Assert.Single(document.RootElement.GetProperty("items").EnumerateArray());
        Assert.Equal("System", audit.GetProperty("actorType").GetString());
        Assert.Equal("Alteracao", audit.GetProperty("action").GetString());
        Assert.Null(audit.GetProperty("actorUserId").GetInt32OrNull());
        Assert.False(audit.GetProperty("previousState").GetProperty("active").GetBoolean());
        Assert.True(audit.GetProperty("newState").GetProperty("active").GetBoolean());
        Assert.DoesNotContain(administrator.Email, json, StringComparison.OrdinalIgnoreCase);
        Assert.DoesNotContain(Password, json, StringComparison.Ordinal);
        Assert.DoesNotContain("hash", json, StringComparison.OrdinalIgnoreCase);
        Assert.DoesNotContain("token", json, StringComparison.OrdinalIgnoreCase);
    }

    [Fact]
    public async Task AuditTrailUsesStableDescendingPaginationAndHumanActorFilter()
    {
        var administrator = await CreateUserAsync(ProfileNames.Administrator);
        using var client = factory.CreateClient();
        await AuthenticateClientAsync(client, administrator.Email);
        var entity = $"AuditPage{Guid.NewGuid():N}";
        var occurredAt = DateTime.UtcNow.AddMinutes(-1);

        for (var recordId = 1; recordId <= 3; recordId++)
        {
            await AddAuditAsync(new Auditoria(
                occurredAt,
                TipoAcaoAuditoria.Consulta,
                entity,
                recordId,
                administrator.Id));
        }

        var response = await client.GetAsync($"/audits?entity={entity}&actorUserId={administrator.Id}&systemOnly=false&page=1&pageSize=2", TestContext.Current.CancellationToken);
        using var document = JsonDocument.Parse(await response.Content.ReadAsStringAsync(TestContext.Current.CancellationToken));

        response.EnsureSuccessStatusCode();
        Assert.Equal(3, document.RootElement.GetProperty("totalCount").GetInt32());
        Assert.Equal(2, document.RootElement.GetProperty("totalPages").GetInt32());
        var items = document.RootElement.GetProperty("items").EnumerateArray().ToArray();
        Assert.Equal(2, items.Length);
        Assert.True(items[0].GetProperty("id").GetInt32() > items[1].GetProperty("id").GetInt32());
        Assert.All(items, item =>
        {
            Assert.Equal("Human", item.GetProperty("actorType").GetString());
            Assert.Equal(administrator.Id, item.GetProperty("actorUserId").GetInt32());
        });
    }

    [Fact]
    public async Task NonAdministratorCannotReadAuditTrail()
    {
        var user = await CreateUserAsync(ProfileNames.Doorman);
        using var client = factory.CreateClient();
        await AuthenticateClientAsync(client, user.Email);

        var response = await client.GetAsync("/audits", TestContext.Current.CancellationToken);

        Assert.Equal(HttpStatusCode.Forbidden, response.StatusCode);
    }

    [Fact]
    public async Task InvalidAuditPeriodReturnsCorrelatedProblemDetails()
    {
        var administrator = await CreateUserAsync(ProfileNames.Administrator);
        using var client = factory.CreateClient();
        await AuthenticateClientAsync(client, administrator.Email);

        var response = await client.GetAsync("/audits?fromUtc=2026-01-01T00:00:00Z&toUtc=2026-04-02T00:00:01Z", TestContext.Current.CancellationToken);
        using var document = JsonDocument.Parse(await response.Content.ReadAsStringAsync(TestContext.Current.CancellationToken));

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        Assert.True(document.RootElement.GetProperty("errors").TryGetProperty("period", out _));
        Assert.False(string.IsNullOrWhiteSpace(
            document.RootElement.GetProperty("correlationId").GetString()));
    }

    [Fact]
    public async Task TransportationScopePrecedesUserFiltersTotalsAndPagination()
    {
        var administrator = await CreateUserAsync(ProfileNames.Administrator);
        var transportation = await CreateUserAsync(ProfileNames.TransportationDepartment);
        using var administratorClient = factory.CreateClient();
        using var transportationClient = factory.CreateClient();
        await AuthenticateClientAsync(administratorClient, administrator.Email);
        await AuthenticateClientAsync(transportationClient, transportation.Email);
        var now = DateTime.UtcNow.AddMinutes(-5);

        // The database is shared by the suite, so these ids must stay out of reach of real records.
        await AddAuditAsync(new Auditoria(now, TipoAcaoAuditoria.Inclusao, nameof(RegistroAcesso), 900_000_101, administrator.Id));
        await AddAuditAsync(new Auditoria(now, TipoAcaoAuditoria.Alteracao, nameof(SolicitacaoCorrecaoAcesso), 900_000_102, administrator.Id));
        await AddAuditAsync(new Auditoria(now, TipoAcaoAuditoria.Inclusao, nameof(Pessoa), 900_000_103, administrator.Id,
            dadosNovos: """{"source":"institutional-driver-authorization"}"""));
        await AddAuditAsync(new Auditoria(now, TipoAcaoAuditoria.Alteracao, nameof(Pessoa), 900_000_104, administrator.Id,
            dadosNovos: """{"source":"campus-driver-registry"}"""));
        await AddAuditAsync(new Auditoria(now, TipoAcaoAuditoria.Alteracao, nameof(Usuario), 900_000_105, administrator.Id,
            dadosNovos: """{"authenticationMethod":"Local"}"""));
        await AddAuditAsync(new Auditoria(now, TipoAcaoAuditoria.Login, nameof(Usuario), 900_000_106, administrator.Id));
        await AddAuditAsync(new Auditoria(now, TipoAcaoAuditoria.Inclusao, nameof(Pessoa), 900_000_107, administrator.Id));
        await AddAuditAsync(new Auditoria(now, TipoAcaoAuditoria.Consulta, "AdministrativeReport", 900_000_108, administrator.Id));
        await AddAuditAsync(new Auditoria(now, TipoAcaoAuditoria.Alteracao, "AuditEventOutsideCatalog", 900_000_109, administrator.Id));
        await AddAuditAsync(new Auditoria(now, TipoAcaoAuditoria.Login, nameof(RegistroAcesso), 900_000_110, administrator.Id));

        var from = Uri.EscapeDataString(now.AddSeconds(-1).ToString("O"));
        var to = Uri.EscapeDataString(now.AddSeconds(1).ToString("O"));
        var filters = $"fromUtc={from}&toUtc={to}&actorUserId={administrator.Id}&systemOnly=false";

        var adminPage = await ReadPageAsync(administratorClient, $"{filters}&page=1&pageSize=2");
        Assert.Equal(10, adminPage.GetProperty("totalCount").GetInt32());
        Assert.Equal(5, adminPage.GetProperty("totalPages").GetInt32());
        Assert.Equal([900_000_110, 900_000_109], RecordIds(adminPage));

        var first = await ReadPageAsync(transportationClient, $"{filters}&page=1&pageSize=2");
        var second = await ReadPageAsync(transportationClient, $"{filters}&page=2&pageSize=2");
        var third = await ReadPageAsync(transportationClient, $"{filters}&page=3&pageSize=2");
        foreach (var page in new[] { first, second, third })
        {
            Assert.Equal(4, page.GetProperty("totalCount").GetInt32());
            Assert.Equal(2, page.GetProperty("totalPages").GetInt32());
        }

        Assert.Equal([900_000_104, 900_000_103], RecordIds(first));
        Assert.Equal([900_000_102, 900_000_101], RecordIds(second));
        Assert.Empty(RecordIds(third));
        var administrative = await ReadPageAsync(administratorClient, $"{filters}&entity=usuario&action=Alteracao&recordId=900000105");
        Assert.Equal([900_000_105], RecordIds(administrative));
        var restricted = await ReadPageAsync(transportationClient, $"{filters}&entity=usuario&action=Alteracao&recordId=900000105");
        Assert.Empty(RecordIds(restricted));
        Assert.Equal(0, restricted.GetProperty("totalCount").GetInt32());
        Assert.Equal(0, restricted.GetProperty("totalPages").GetInt32());
        var registeredPeople = await ReadPageAsync(transportationClient, $"{filters}&entity=Pessoa&action=Alteracao");
        Assert.Equal([900_000_104], RecordIds(registeredPeople));
    }

    [Fact]
    public async Task AccountProfileAuditPreservesAccentsInTheOriginalApiResponse()
    {
        var administrator = await CreateUserAsync(ProfileNames.Administrator);
        var fictitiousAccount = await CreateUserAsync(ProfileNames.Doorman);
        await CreateUserAsync(ProfileNames.SecurityGuard);
        using var client = factory.CreateClient();
        await AuthenticateClientAsync(client, administrator.Email);
        const string reason = "Revisão fictícia por Lívia Gonçalves";
        using var change = await client.PutAsJsonAsync($"/users/{fictitiousAccount.Id}/profile", new
        {
            profileName = ProfileNames.SecurityGuard,
            reason
        }, TestContext.Current.CancellationToken);

        change.EnsureSuccessStatusCode();

        var page = await ReadPageAsync(client,
            $"entity=Usuario&action=Alteracao&recordId={fictitiousAccount.Id}&actorUserId={administrator.Id}");
        var audit = Assert.Single(page.GetProperty("items").EnumerateArray());
        Assert.Equal(reason, audit.GetProperty("newState").GetProperty("reason").GetString());
    }

    [Fact]
    public async Task AccentedAccountNameSentAsRawUtf8SurvivesCreationAndAuditTrail()
    {
        const string accountName = "Conceição Araújo de Ávila";
        const string reason = $"Mudança de função de {accountName}";
        var administrator = await CreateUserAsync(ProfileNames.Administrator);
        await CreateUserAsync(ProfileNames.Doorman);
        await CreateUserAsync(ProfileNames.SecurityGuard);
        using var client = factory.CreateClient();
        await AuthenticateClientAsync(client, administrator.Email);
        var email = $"accented-{Guid.NewGuid():N}@example.test";

        // Browsers send raw UTF-8, while PostAsJsonAsync escapes non-ASCII characters.
        using var creationBody = RawUtf8Json(
            $$"""{"name":"{{accountName}}","email":"{{email}}","profileName":"{{ProfileNames.Doorman}}"}""");
        using var creation = await client.PostAsync("/users", creationBody, TestContext.Current.CancellationToken);
        Assert.Equal(HttpStatusCode.Created, creation.StatusCode);
        var accountId = (await ReadStrictUtf8JsonAsync(creation)).GetProperty("id").GetInt32();

        using var changeBody = RawUtf8Json(
            $$"""{"profileName":"{{ProfileNames.SecurityGuard}}","reason":"{{reason}}"}""");
        using var change = await client.PutAsync(
            $"/users/{accountId}/profile", changeBody, TestContext.Current.CancellationToken);
        change.EnsureSuccessStatusCode();

        using var accounts = await client.GetAsync($"/users?search={email}", TestContext.Current.CancellationToken);
        var account = Assert.Single((await ReadStrictUtf8JsonAsync(accounts)).GetProperty("items").EnumerateArray());
        Assert.Equal(accountName, account.GetProperty("name").GetString());

        using var audits = await client.GetAsync(
            $"/audits?entity=Usuario&recordId={accountId}", TestContext.Current.CancellationToken);
        var entries = (await ReadStrictUtf8JsonAsync(audits)).GetProperty("items").EnumerateArray().ToArray();
        var changed = Assert.Single(entries, item => item.GetProperty("action").GetString() == "Alteracao");
        Assert.Equal(reason, changed.GetProperty("newState").GetProperty("reason").GetString());

        // The stored state never copies the name; the response reads the current one.
        var created = Assert.Single(entries, item => item.GetProperty("action").GetString() == "Inclusao");
        Assert.False(created.GetProperty("newState").TryGetProperty("name", out _));
        Assert.Equal(accountName, created.GetProperty("subject").GetProperty("name").GetString());
    }

    [Fact]
    public async Task BothProfilesReadWhoActedAndWhatTheRecordIsAbout()
    {
        var administrator = await CreateUserAsync(ProfileNames.Administrator);
        var transportation = await CreateUserAsync(ProfileNames.TransportationDepartment);
        var actor = await CreateUserAsync(ProfileNames.Doorman);
        var now = DateTime.UtcNow.AddMinutes(-5);
        var records = await SeedRecordsAsync(actor.Id, now);
        await DeactivateAsync(actor.Id);

        await AddAuditAsync(new Auditoria(now, TipoAcaoAuditoria.Inclusao, nameof(Pessoa), records.DriverPersonId, actor.Id,
            dadosNovos: """{"source":"institutional-driver-authorization"}"""));
        await AddAuditAsync(new Auditoria(now, TipoAcaoAuditoria.Alteracao, nameof(Pessoa), records.DriverPersonId, actor.Id,
            dadosNovos: """{"source":"campus-driver-registry","operation":"deactivate"}"""));
        foreach (var (entity, action, recordId) in new[]
                 {
                     (nameof(RegistroAcesso), TipoAcaoAuditoria.Inclusao, records.AccessId),
                     (nameof(ReconciliacaoContingencia), TipoAcaoAuditoria.Alteracao, records.AccessId),
                     (nameof(SolicitacaoCorrecaoAcesso), TipoAcaoAuditoria.Inclusao, records.AccessCorrectionId),
                     (nameof(Veiculo), TipoAcaoAuditoria.Alteracao, records.FleetVehicleId),
                     (nameof(UsoVeiculoInstitucional), TipoAcaoAuditoria.Inclusao, records.UsageId),
                     (nameof(SolicitacaoCorrecaoQuilometragem), TipoAcaoAuditoria.Inclusao, records.MileageCorrectionId),
                     (nameof(EventoAcesso), TipoAcaoAuditoria.Inclusao, records.EventId),
                     (nameof(MotoristaInstitucional), TipoAcaoAuditoria.Alteracao, records.DriverId),
                     (nameof(IncidenteContingencia), TipoAcaoAuditoria.Inclusao, records.SheetId),
                     (nameof(Veiculo), TipoAcaoAuditoria.Alteracao, 900_000_201)
                 })
        {
            await AddAuditAsync(new Auditoria(now, action, entity, recordId, actor.Id));
        }

        foreach (var reader in new[] { administrator, transportation })
        {
            using var client = factory.CreateClient();
            await AuthenticateClientAsync(client, reader.Email);
            var page = await ReadPageAsync(client, $"actorUserId={actor.Id}&pageSize=50");
            var items = page.GetProperty("items").EnumerateArray().ToArray();

            Assert.Equal(12, items.Length);
            Assert.All(items, item =>
            {
                Assert.Equal(actor.Name, item.GetProperty("actorName").GetString());
                Assert.Equal(ProfileNames.Doorman, item.GetProperty("actorProfile").GetString());
                Assert.Equal(JsonValueKind.Null, item.GetProperty("report").ValueKind);
            });
            AssertSubject(items, nameof(RegistroAcesso), records.AccessId, records.VisitorPlate, null);
            AssertSubject(items, nameof(ReconciliacaoContingencia), records.AccessId, records.VisitorPlate, null);
            AssertSubject(items, nameof(SolicitacaoCorrecaoAcesso), records.AccessCorrectionId, records.VisitorPlate, null);
            AssertSubject(items, nameof(Veiculo), records.FleetVehicleId, null, records.FleetIdentification);
            AssertSubject(items, nameof(UsoVeiculoInstitucional), records.UsageId, null, records.FleetIdentification);
            AssertSubject(items, nameof(SolicitacaoCorrecaoQuilometragem), records.MileageCorrectionId, null, records.FleetIdentification);
            AssertSubject(items, nameof(EventoAcesso), records.EventId, null, records.EventName);
            AssertSubject(items, nameof(MotoristaInstitucional), records.DriverId, null, records.DriverName);
            AssertSubject(items, nameof(IncidenteContingencia), records.SheetId, null, records.SheetReference);
            Assert.All(items.Where(item => item.GetProperty("entity").GetString() == nameof(Pessoa)), item =>
                Assert.Equal(records.DriverName, item.GetProperty("subject").GetProperty("name").GetString()));
            Assert.Equal(JsonValueKind.Null, Assert.Single(items, item =>
                item.GetProperty("recordId").GetInt32() == 900_000_201).GetProperty("subject").ValueKind);

            var json = page.GetRawText();
            Assert.DoesNotContain(actor.Email, json, StringComparison.OrdinalIgnoreCase);
            Assert.DoesNotContain(records.DriverDocument, json, StringComparison.Ordinal);
            Assert.DoesNotContain(records.EventContact, json, StringComparison.OrdinalIgnoreCase);
        }
    }

    [Fact]
    public async Task AccountAndUnclassifiedPeopleAreNamedOnlyWhereTheProfileAlreadyReadsThem()
    {
        var administrator = await CreateUserAsync(ProfileNames.Administrator);
        var transportation = await CreateUserAsync(ProfileNames.TransportationDepartment);
        var account = await CreateUserAsync(ProfileNames.SecurityGuard);
        var now = DateTime.UtcNow.AddMinutes(-5);
        await AddAuditAsync(new Auditoria(now, TipoAcaoAuditoria.Alteracao, nameof(Usuario), account.Id, administrator.Id));
        await AddAuditAsync(new Auditoria(now, TipoAcaoAuditoria.Login, nameof(Usuario), account.Id, account.Id));
        await AddAuditAsync(new Auditoria(now, TipoAcaoAuditoria.Inclusao, nameof(Pessoa), account.PersonId, administrator.Id));
        await AddAuditAsync(new Auditoria(now, TipoAcaoAuditoria.Inclusao, nameof(Pessoa), account.PersonId, administrator.Id,
            dadosNovos: """{"source":"future-source"}"""));

        using var administratorClient = factory.CreateClient();
        await AuthenticateClientAsync(administratorClient, administrator.Email);
        var accounts = await ReadPageAsync(administratorClient, $"entity=Usuario&recordId={account.Id}");
        Assert.Equal(2, accounts.GetProperty("totalCount").GetInt32());
        Assert.All(accounts.GetProperty("items").EnumerateArray(), item =>
            Assert.Equal(account.Name, item.GetProperty("subject").GetProperty("name").GetString()));
        var people = await ReadPageAsync(administratorClient, $"entity=Pessoa&recordId={account.PersonId}");
        Assert.Equal(2, people.GetProperty("totalCount").GetInt32());
        Assert.All(people.GetProperty("items").EnumerateArray(), item =>
            Assert.Equal(JsonValueKind.Null, item.GetProperty("subject").ValueKind));

        using var transportationClient = factory.CreateClient();
        await AuthenticateClientAsync(transportationClient, transportation.Email);
        foreach (var filter in new[]
                 {
                     $"recordId={account.Id}&entity=Usuario", $"recordId={account.PersonId}&entity=Pessoa",
                     $"actorUserId={account.Id}"
                 })
        {
            var restricted = await ReadPageAsync(transportationClient, filter);
            Assert.Equal(0, restricted.GetProperty("totalCount").GetInt32());
            Assert.DoesNotContain(account.Name, restricted.GetRawText(), StringComparison.Ordinal);
        }
    }

    [Fact]
    public async Task ReportFactsLeaveTheConsultedPeriodOut()
    {
        var administrator = await CreateUserAsync(ProfileNames.Administrator);
        using var client = factory.CreateClient();
        await AuthenticateClientAsync(client, administrator.Email);
        var now = DateTime.UtcNow.AddMinutes(-5);
        foreach (var details in new[]
                 {
                     """{"Operation":"Export","ReportType":"VehicleMovements","From":"2030-01-02","To":"2030-01-03","Result":"Success"}""",
                     """{"Operation":"Export"}""", "[]", "not json", null
                 })
        {
            await AddAuditAsync(new Auditoria(
                now, TipoAcaoAuditoria.Consulta, "AdministrativeReport", administrator.Id, administrator.Id, detalhes: details));
        }

        var page = await ReadPageAsync(client, $"entity=AdministrativeReport&actorUserId={administrator.Id}");
        var reports = page.GetProperty("items").EnumerateArray()
            .OrderBy(item => item.GetProperty("id").GetInt32())
            .Select(item => item.GetProperty("report")).ToArray();

        Assert.Equal(5, reports.Length);
        Assert.Equal("""{"operation":"Export","reportType":"VehicleMovements","result":"Success"}""", reports[0].GetRawText());
        Assert.All(reports[1..], report => Assert.Equal(JsonValueKind.Null, report.ValueKind));
    }

    [Theory]
    [InlineData(AuditTrailScope.Operational)]
    [InlineData(AuditTrailScope.Complete)]
    public async Task NumberOfQueriesDoesNotGrowWithTheRowsOfThePage(AuditTrailScope scope)
    {
        var now = DateTime.UtcNow.AddMinutes(-5);
        var entity = nameof(RegistroAcesso);
        var firstActor = await CreateUserAsync(ProfileNames.Doorman);
        await AddAuditAsync(new Auditoria(now, TipoAcaoAuditoria.Inclusao, entity,
            (await SeedRecordsAsync(firstActor.Id, now)).AccessId, firstActor.Id));
        for (var row = 0; row < 4; row++)
        {
            var actor = await CreateUserAsync(ProfileNames.Doorman);
            await AddAuditAsync(new Auditoria(now, TipoAcaoAuditoria.Inclusao, entity,
                (await SeedRecordsAsync(actor.Id, now)).AccessId, actor.Id));
        }

        var single = await CountQueriesAsync(scope, entity, now, pageSize: 1);
        var several = await CountQueriesAsync(scope, entity, now, pageSize: 5);

        Assert.Equal(1, single.Rows);
        Assert.Equal(5, several.Rows);
        // Count, page, accounts and accesses.
        Assert.Equal(4, single.Queries);
        Assert.Equal(single.Queries, several.Queries);
    }

    private async Task<(int Rows, int Queries)> CountQueriesAsync(
        AuditTrailScope scope, string entity, DateTime at, int pageSize)
    {
        using var services = factory.Services.CreateScope();
        var connectionString = services.ServiceProvider
            .GetRequiredService<ControleAcessoVeiculosDbContext>().Database.GetConnectionString();
        var counter = new QueryCounter();
        await using var dbContext = new ControleAcessoVeiculosDbContext(
            new DbContextOptionsBuilder<ControleAcessoVeiculosDbContext>()
                .UseNpgsql(connectionString).AddInterceptors(counter).Options);
        var page = await new AuditTrailStore(dbContext).SearchAsync(
            new(scope, at.AddSeconds(-1), at.AddSeconds(1), null, entity, null, null, null, 1, pageSize),
            TestContext.Current.CancellationToken);
        Assert.All(page.Items, item =>
        {
            Assert.NotNull(item.ActorName);
            Assert.NotNull(item.Subject?.Plate);
        });
        return (page.Items.Count, counter.Queries);
    }

    private static void AssertSubject(
        JsonElement[] items, string entity, int recordId, string? plate, string? name)
    {
        var subject = Assert.Single(items, item =>
            item.GetProperty("entity").GetString() == entity &&
            item.GetProperty("recordId").GetInt32() == recordId).GetProperty("subject");
        Assert.Equal(plate, subject.GetProperty("plate").GetString());
        Assert.Equal(name, subject.GetProperty("name").GetString());
    }

    private async Task DeactivateAsync(int userId)
    {
        using var scope = factory.Services.CreateScope();
        var dbContext = scope.ServiceProvider.GetRequiredService<ControleAcessoVeiculosDbContext>();
        await dbContext.Usuarios.Where(user => user.Id == userId)
            .ExecuteUpdateAsync(user => user.SetProperty(item => item.Ativo, false));
    }

    /// <summary>One fictitious record of each kind that an audit row can point to.</summary>
    private async Task<SeededRecords> SeedRecordsAsync(int actorId, DateTime at)
    {
        using var scope = factory.Services.CreateScope();
        var dbContext = scope.ServiceProvider.GetRequiredService<ControleAcessoVeiculosDbContext>();
        var suffix = Guid.NewGuid().ToString("N");
        var plate = $"TST{Random.Shared.Next(1000, 9999)}";
        while (await dbContext.Veiculos.AnyAsync(vehicle => vehicle.Placa == plate))
            plate = $"TST{Random.Shared.Next(1000, 9999)}";
        var visitor = new Veiculo(plate, "Automóvel", null, false);
        var fleet = new Veiculo(null, "Van", $"Van Fictícia {suffix}", true);
        var driver = new Pessoa($"Motorista Fictício {suffix}", "Matricula", $"DOC-{suffix[..12]}");
        var category = new CategoriaAcesso($"Categoria {suffix}");
        dbContext.AddRange(visitor, fleet, driver, category);
        await dbContext.SaveChangesAsync();

        var access = new RegistroAcesso(visitor.Id, driver.Id, category.Id, at, "Visita fictícia", actorId);
        var usage = new UsoVeiculoInstitucional(fleet.Id, driver.Id, at, 100, "Rota fictícia", actorId);
        var authorization = new MotoristaInstitucional(driver.Id, actorId, at);
        var contact = $"evento-{suffix}@example.test";
        var gathering = new EventoAcesso($"Evento Fictício {suffix}", "Responsável Fictício", null,
            at, at.AddHours(1), "Auditório", false, LocalEstacionamentoEvento.Interno, null, actorId, at);
        gathering.DefinirContato(contact, null);
        var sheet = new IncidenteContingencia(Guid.NewGuid(), $"Folha {suffix}", at.AddMinutes(-2), at.AddMinutes(-1), actorId, at);
        dbContext.AddRange(access, usage, authorization, gathering, sheet);
        await dbContext.SaveChangesAsync();

        var accessCorrection = new SolicitacaoCorrecaoAcesso(Guid.NewGuid(), access.Id, actorId,
            new(category.Id, "Visita fictícia", null), new(category.Id, "Entrega fictícia", null), "Motivo fictício", at);
        var mileageCorrection = new SolicitacaoCorrecaoQuilometragem(
            Guid.NewGuid(), usage.Id, actorId, new(100, null), new(110, null), "Motivo fictício", at);
        dbContext.AddRange(accessCorrection, mileageCorrection);
        await dbContext.SaveChangesAsync();
        return new(access.Id, accessCorrection.Id, plate, fleet.Id, fleet.IdentificacaoVeiculo!, usage.Id,
            mileageCorrection.Id, gathering.Id, gathering.Nome, contact, authorization.Id, driver.Id, driver.Nome,
            driver.DocumentoNumero!, sheet.Id, sheet.ReferenciaPapel);
    }

    private static StringContent RawUtf8Json(string json) => new(json, Encoding.UTF8, "application/json");

    private static async Task<JsonElement> ReadStrictUtf8JsonAsync(HttpResponseMessage response)
    {
        response.EnsureSuccessStatusCode();
        Assert.Equal("utf-8", response.Content.Headers.ContentType?.CharSet);
        var bytes = await response.Content.ReadAsByteArrayAsync(TestContext.Current.CancellationToken);
        var json = new UTF8Encoding(false, throwOnInvalidBytes: true).GetString(bytes);
        using var document = JsonDocument.Parse(json);
        return document.RootElement.Clone();
    }

    private static int[] RecordIds(JsonElement page) =>
        page.GetProperty("items").EnumerateArray().Select(item => item.GetProperty("recordId").GetInt32()).ToArray();

    private static async Task<JsonElement> ReadPageAsync(HttpClient client, string filters) =>
        await client.GetFromJsonAsync<JsonElement>($"/audits?{filters}", TestContext.Current.CancellationToken);

    private async Task<TestUser> CreateUserAsync(string profileName)
    {
        using var scope = factory.Services.CreateScope();
        var dbContext = scope.ServiceProvider.GetRequiredService<ControleAcessoVeiculosDbContext>();
        var passwordHasher = scope.ServiceProvider.GetRequiredService<IPasswordHashService>();
        var suffix = Guid.NewGuid().ToString("N");
        var profile = await dbContext.Perfis.SingleOrDefaultAsync(item => item.Nome == profileName);

        if (profile is null)
        {
            profile = new Perfil(profileName, "Perfil criado exclusivamente para teste de integração.");
            dbContext.Perfis.Add(profile);
        }

        var person = new Pessoa($"Pessoa de Teste {suffix}");
        dbContext.Pessoas.Add(person);
        await dbContext.SaveChangesAsync();

        var email = $"audit-{suffix}@example.test";
        var user = new Usuario(email, passwordHasher.Hash(Password), person.Id, profile.Id);
        dbContext.Usuarios.Add(user);
        await dbContext.SaveChangesAsync();
        return new TestUser(user.Id, email, person.Id, person.Nome);
    }

    private static async Task AuthenticateClientAsync(HttpClient client, string email)
    {
        var login = await client.PostAsJsonAsync("/auth/login", new
        {
            email,
            password = Password
        });
        var body = await login.Content.ReadFromJsonAsync<LoginResponse>();
        login.EnsureSuccessStatusCode();
        Assert.NotNull(body);
        client.DefaultRequestHeaders.Authorization =
            new AuthenticationHeaderValue("Bearer", body.AccessToken);
    }

    private async Task AddAuditAsync(Auditoria audit)
    {
        using var scope = factory.Services.CreateScope();
        var dbContext = scope.ServiceProvider.GetRequiredService<ControleAcessoVeiculosDbContext>();
        dbContext.Auditorias.Add(audit);
        await dbContext.SaveChangesAsync();
    }

    private sealed record TestUser(int Id, string Email, int PersonId, string Name);
    private sealed record SeededRecords(
        int AccessId, int AccessCorrectionId, string VisitorPlate, int FleetVehicleId, string FleetIdentification,
        int UsageId, int MileageCorrectionId, int EventId, string EventName, string EventContact, int DriverId,
        int DriverPersonId, string DriverName, string DriverDocument, int SheetId, string SheetReference);
    private sealed class QueryCounter : DbCommandInterceptor
    {
        public int Queries { get; private set; }

        public override ValueTask<InterceptionResult<DbDataReader>> ReaderExecutingAsync(
            DbCommand command, CommandEventData eventData, InterceptionResult<DbDataReader> result,
            CancellationToken cancellationToken = default)
        {
            Queries++;
            return new(result);
        }
    }

    private sealed record LoginResponse(string AccessToken, DateTime ExpiresAtUtc);
}

internal static class NullableJsonElementExtensions
{
    public static int? GetInt32OrNull(this JsonElement element) =>
        element.ValueKind == JsonValueKind.Null ? null : element.GetInt32();
}
