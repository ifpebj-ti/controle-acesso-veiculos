using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using ControleAcessoVeiculos.Application.Authentication;
using ControleAcessoVeiculos.Application.Authorization;
using ControleAcessoVeiculos.Domain.Entities;
using ControleAcessoVeiculos.Domain.Enums;
using ControleAcessoVeiculos.Infrastructure.Data;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;

namespace ControleAcessoVeiculos.IntegrationTests;

[Collection(IntegrationTestCollection.Name)]
public sealed class InstitutionalDriverTests(ApiFactory factory)
{
    [Fact]
    public async Task TransportationUserCanAuthorizeAndOperationalUserCanListDriver()
    {
        const string password = "Test-only-password-123!";
        var (managerId, managerEmail) = await CreateUserAsync(
            ProfileNames.TransportationDepartment,
            password);
        var (_, doormanEmail) = await CreateUserAsync(ProfileNames.Doorman, password);
        using var manager = factory.CreateClient();
        await AuthenticateClientAsync(manager, managerEmail, password);
        var suffix = Guid.NewGuid().ToString("N")[..8];
        var name = $" Motorista {suffix} ";
        var documentNumber = $"DOC{suffix}";

        var response = await manager.PostAsJsonAsync("/institutional-drivers", new { name, documentType = " id ", documentNumber }, cancellationToken: TestContext.Current.CancellationToken);
        var created = await response.Content.ReadFromJsonAsync<DriverResponse>(cancellationToken: TestContext.Current.CancellationToken);

        Assert.Equal(HttpStatusCode.Created, response.StatusCode);
        Assert.NotNull(created);
        Assert.Equal(name.Trim(), created.Name);
        Assert.Equal(managerId, created.AuthorizedById);

        using var doorman = factory.CreateClient();
        await AuthenticateClientAsync(doorman, doormanEmail, password);
        var drivers = await doorman.GetFromJsonAsync<List<DriverResponse>>("/institutional-drivers", cancellationToken: TestContext.Current.CancellationToken);
        Assert.Contains(drivers!, item => item.Id == created.Id);

        using var scope = factory.Services.CreateScope();
        var dbContext = scope.ServiceProvider.GetRequiredService<ControleAcessoVeiculosDbContext>();
        var audits = await dbContext.Auditorias.AsNoTracking()
            .Where(item =>
                (item.Entidade == nameof(Pessoa) && item.RegistroId == created.PersonId) ||
                (item.Entidade == nameof(MotoristaInstitucional) &&
                    item.RegistroId == created.Id))
            .ToListAsync(cancellationToken: TestContext.Current.CancellationToken);
        Assert.Equal(2, audits.Count);
        Assert.All(audits, audit => Assert.Equal(managerId, audit.UsuarioId));
        var auditContent = string.Join(
            ' ',
            audits.SelectMany(item => new[] { item.DadosNovos, item.Detalhes })
                .Where(item => item is not null));
        Assert.DoesNotContain(name.Trim(), auditContent, StringComparison.OrdinalIgnoreCase);
        Assert.DoesNotContain(documentNumber, auditContent, StringComparison.OrdinalIgnoreCase);
    }

    [Fact]
    public async Task DriverEndpointsEnforceAuthenticationAuthorizationAndValidation()
    {
        const string password = "Test-only-password-123!";
        using var anonymous = factory.CreateClient();
        Assert.Equal(
            HttpStatusCode.Unauthorized,
            (await anonymous.GetAsync("/institutional-drivers", TestContext.Current.CancellationToken)).StatusCode);

        var (_, doormanEmail) = await CreateUserAsync(ProfileNames.Doorman, password);
        using var doorman = factory.CreateClient();
        await AuthenticateClientAsync(doorman, doormanEmail, password);
        Assert.Equal(
            HttpStatusCode.Forbidden,
            (await doorman.PostAsJsonAsync("/institutional-drivers", new { name = "Motorista" }, cancellationToken: TestContext.Current.CancellationToken)).StatusCode);

        var (_, managerEmail) = await CreateUserAsync(
            ProfileNames.TransportationDepartment,
            password);
        using var manager = factory.CreateClient();
        await AuthenticateClientAsync(manager, managerEmail, password);
        Assert.Equal(
            HttpStatusCode.BadRequest,
            (await manager.PostAsJsonAsync("/institutional-drivers", new { name = " ", documentType = "CPF" }, cancellationToken: TestContext.Current.CancellationToken)).StatusCode);
    }

    [Fact]
    public async Task KnownDocumentWithAnotherNameIsRefusedWithoutRevealingTheStoredName()
    {
        const string password = "Test-only-password-123!";
        var (_, email) = await CreateUserAsync(ProfileNames.TransportationDepartment, password);
        using var manager = factory.CreateClient();
        await AuthenticateClientAsync(manager, email, password);
        var suffix = Guid.NewGuid().ToString("N")[..8];
        var storedName = $"João Fictício {suffix}";
        var documentNumber = $"DOC{suffix}";
        using (var scope = factory.Services.CreateScope())
        {
            var dbContext = scope.ServiceProvider.GetRequiredService<ControleAcessoVeiculosDbContext>();
            dbContext.Pessoas.Add(new Pessoa(storedName, "ID", documentNumber));
            await dbContext.SaveChangesAsync(TestContext.Current.CancellationToken);
        }

        var refused = await manager.PostAsJsonAsync("/institutional-drivers",
            new { name = $"Outra Pessoa {suffix}", documentType = "ID", documentNumber },
            TestContext.Current.CancellationToken);

        await ConflictAssert.HasCodeAsync(refused, "institutional_driver_document_has_another_name");
        Assert.DoesNotContain("Fict", await refused.Content.ReadAsStringAsync(TestContext.Current.CancellationToken),
            StringComparison.Ordinal);

        // Accents, case and repeated spaces do not make another person.
        var accepted = await manager.PostAsJsonAsync("/institutional-drivers",
            new { name = $"JOAO  FICTICIO {suffix}", documentType = "ID", documentNumber },
            TestContext.Current.CancellationToken);
        Assert.Equal(HttpStatusCode.Created, accepted.StatusCode);
    }

    [Fact]
    public async Task DuplicateAuthorizationConflictsAndDeactivationCanBeReactivated()
    {
        const string password = "Test-only-password-123!";
        var (managerId, email) = await CreateUserAsync(ProfileNames.TransportationDepartment, password);
        using var client = factory.CreateClient();
        await AuthenticateClientAsync(client, email, password);
        var suffix = Guid.NewGuid().ToString("N")[..8];
        var request = new
        {
            name = $"Motorista {suffix}",
            documentType = "ID",
            documentNumber = $"DUP{suffix}"
        };

        var responses = await Task.WhenAll(
            client.PostAsJsonAsync(
                "/institutional-drivers",
                request,
                TestContext.Current.CancellationToken),
            client.PostAsJsonAsync(
                "/institutional-drivers",
                request,
                TestContext.Current.CancellationToken));
        Assert.Single(responses, item => item.StatusCode == HttpStatusCode.Created);
        await ConflictAssert.HasCodeAsync(
            Assert.Single(responses, item => item.StatusCode == HttpStatusCode.Conflict),
            "institutional_driver_already_active");
        var createdResponse = responses.Single(item => item.StatusCode == HttpStatusCode.Created);
        var created = await createdResponse.Content.ReadFromJsonAsync<DriverResponse>(cancellationToken: TestContext.Current.CancellationToken);
        Assert.NotNull(created);

        Assert.Equal(
            HttpStatusCode.NoContent,
            (await client.DeleteAsync($"/institutional-drivers/{created.Id}", TestContext.Current.CancellationToken)).StatusCode);
        await ConflictAssert.HasCodeAsync(
            await client.DeleteAsync($"/institutional-drivers/{created.Id}", TestContext.Current.CancellationToken),
            "institutional_driver_already_inactive");
        var active = await client.GetFromJsonAsync<List<DriverResponse>>("/institutional-drivers", cancellationToken: TestContext.Current.CancellationToken);
        Assert.DoesNotContain(active!, item => item.Id == created.Id);

        var reactivation = await client.PostAsJsonAsync("/institutional-drivers", request, cancellationToken: TestContext.Current.CancellationToken);
        var reactivated = await reactivation.Content.ReadFromJsonAsync<DriverResponse>(cancellationToken: TestContext.Current.CancellationToken);
        Assert.Equal(HttpStatusCode.Created, reactivation.StatusCode);
        Assert.NotNull(reactivated);
        Assert.Equal(created.Id, reactivated.Id);
        Assert.Equal(managerId, reactivated.UpdatedById);
    }

    [Theory]
    [InlineData(true)]
    [InlineData(false)]
    public async Task RepeatedDriverNameRequiresConfirmation(bool originalIsActive)
    {
        var ct = TestContext.Current.CancellationToken;
        const string password = "Test-only-password-123!";
        var (_, email) = await CreateUserAsync(ProfileNames.TransportationDepartment, password);
        using var client = factory.CreateClient();
        await AuthenticateClientAsync(client, email, password);
        var suffix = Guid.NewGuid().ToString("N")[..8];
        var documentNumber = $"HOM{suffix}";

        var first = await client.PostAsJsonAsync("/institutional-drivers",
            new { name = $"José da Silva {suffix}", documentType = "ID", documentNumber }, ct);
        Assert.Equal(HttpStatusCode.Created, first.StatusCode);
        var original = (await first.Content.ReadFromJsonAsync<DriverResponse>(ct))!;
        if (!originalIsActive)
            (await client.DeleteAsync($"/institutional-drivers/{original.Id}", ct)).EnsureSuccessStatusCode();

        var repeatedName = $"  JOSE  da silva {suffix.ToUpperInvariant()} ";
        var warned = await client.PostAsJsonAsync("/institutional-drivers", new { name = repeatedName }, ct);
        await ConflictAssert.HasCodeAsync(warned, originalIsActive
            ? "institutional_driver_name_matches_active"
            : "institutional_driver_name_matches_inactive");
        var text = await warned.Content.ReadAsStringAsync(ct);
        Assert.DoesNotContain(documentNumber, text, StringComparison.OrdinalIgnoreCase);
        Assert.DoesNotContain(suffix, text, StringComparison.OrdinalIgnoreCase);
        using (var body = System.Text.Json.JsonDocument.Parse(text))
        {
            var error = Assert.Single(body.RootElement.GetProperty("errors").EnumerateObject());
            Assert.Equal("possibleDuplicate", error.Name);
            Assert.Contains(originalIsActive ? "ativo" : "desativado", error.Value[0].GetString());
        }

        var confirmed = await client.PostAsJsonAsync("/institutional-drivers",
            new { name = repeatedName, confirmPossibleDuplicate = true }, ct);
        Assert.Equal(HttpStatusCode.Created, confirmed.StatusCode);
        var other = (await confirmed.Content.ReadFromJsonAsync<DriverResponse>(ct))!;
        Assert.NotEqual(original.PersonId, other.PersonId);

        using var scope = factory.Services.CreateScope();
        var dbContext = scope.ServiceProvider.GetRequiredService<ControleAcessoVeiculosDbContext>();
        var audit = Assert.Single(await dbContext.Auditorias.AsNoTracking()
            .Where(item => item.Entidade == nameof(MotoristaInstitucional) && item.RegistroId == other.Id)
            .ToListAsync(ct));
        Assert.Contains("possibleDuplicateConfirmed", audit.DadosNovos);
        Assert.DoesNotContain(suffix, audit.DadosNovos, StringComparison.OrdinalIgnoreCase);
    }

    [Fact]
    public async Task ConcurrentAuthorizationsWithTheSameNameWarnTheSecondRequest()
    {
        var ct = TestContext.Current.CancellationToken;
        const string password = "Test-only-password-123!";
        var (_, email) = await CreateUserAsync(ProfileNames.TransportationDepartment, password);
        using var client = factory.CreateClient();
        await AuthenticateClientAsync(client, email, password);
        var request = new { name = $"Motorista {Guid.NewGuid():N}" };

        var responses = await Task.WhenAll(Enumerable.Range(0, 5).Select(_ =>
            client.PostAsJsonAsync("/institutional-drivers", request, ct)));

        Assert.Single(responses, item => item.StatusCode == HttpStatusCode.Created);
        Assert.Equal(4, responses.Count(item => item.StatusCode == HttpStatusCode.Conflict));
    }

    [Theory]
    [InlineData(ProfileNames.Doorman)]
    [InlineData(ProfileNames.SecurityGuard)]
    [InlineData(ProfileNames.Administrator)]
    public async Task OtherProfilesCannotConfirmARepeatedDriver(string profileName)
    {
        const string password = "Test-only-password-123!";
        var (_, email) = await CreateUserAsync(profileName, password);
        using var client = factory.CreateClient();
        await AuthenticateClientAsync(client, email, password);

        var response = await client.PostAsJsonAsync("/institutional-drivers",
            new { name = "Motorista", confirmPossibleDuplicate = true }, TestContext.Current.CancellationToken);

        Assert.Equal(HttpStatusCode.Forbidden, response.StatusCode);
    }

    [Theory]
    [InlineData(true)]
    [InlineData(false)]
    public async Task ManagersListAndReactivateTheSameDriver(bool hasDocument)
    {
        var ct = TestContext.Current.CancellationToken;
        const string password = "Test-only-password-123!";
        var (managerId, email) = await CreateUserAsync(ProfileNames.TransportationDepartment, password);
        using var client = factory.CreateClient();
        await AuthenticateClientAsync(client, email, password);
        var suffix = Guid.NewGuid().ToString("N")[..8];
        var documentNumber = hasDocument ? $"REA{suffix}" : null;
        var driver = await AuthorizeAsync(client, $"Motorista {suffix}", documentNumber);
        var usageId = await SeedReturnedTripAsync(driver.PersonId, managerId);

        Assert.DoesNotContain(suffix, await client.GetStringAsync("/institutional-drivers/inactive", ct));
        await DeactivateAsync(client, driver.Id);

        var text = await client.GetStringAsync("/institutional-drivers/inactive", ct);
        Assert.DoesNotContain("document", text, StringComparison.OrdinalIgnoreCase);
        Assert.DoesNotContain($"REA{suffix}", text, StringComparison.OrdinalIgnoreCase);
        var inactive = (await client.GetFromJsonAsync<List<DriverResponse>>("/institutional-drivers/inactive", ct))!;
        Assert.Equal(driver.PersonId, Assert.Single(inactive, item => item.Id == driver.Id).PersonId);

        var responses = await Task.WhenAll(Enumerable.Range(0, 5).Select(_ =>
            client.PostAsync($"/institutional-drivers/{driver.Id}/reactivation", null, ct)));

        Assert.Single(responses, item => item.StatusCode == HttpStatusCode.NoContent);
        var refused = responses.Where(item => item.StatusCode == HttpStatusCode.Conflict).ToList();
        Assert.Equal(4, refused.Count);
        await ConflictAssert.HasCodeAsync(refused[0], "institutional_driver_already_active");
        Assert.Contains("já está ativ", await ReadErrorAsync(refused[0], "driver"));
        var active = (await client.GetFromJsonAsync<List<DriverResponse>>("/institutional-drivers", ct))!;
        Assert.Equal(driver.PersonId, Assert.Single(active, item => item.Id == driver.Id).PersonId);
        Assert.DoesNotContain(suffix, await client.GetStringAsync("/institutional-drivers/inactive", ct));

        using var scope = factory.Services.CreateScope();
        var dbContext = scope.ServiceProvider.GetRequiredService<ControleAcessoVeiculosDbContext>();
        Assert.Equal(driver.PersonId, (await dbContext.UsosVeiculosInstitucionais
            .SingleAsync(item => item.Id == usageId, ct)).MotoristaId);
        Assert.Equal(1, await dbContext.Pessoas.CountAsync(item => item.Nome == driver.Name, ct));
        // Authorization, deactivation and one reactivation.
        var audits = await dbContext.Auditorias.AsNoTracking()
            .Where(item => item.Entidade == nameof(MotoristaInstitucional) && item.RegistroId == driver.Id)
            .OrderBy(item => item.Id).ToListAsync(ct);
        Assert.Equal(3, audits.Count);
        Assert.Equal(managerId, audits[2].UsuarioId);
        Assert.Contains("false", audits[2].DadosAnteriores);
        Assert.Contains("true", audits[2].DadosNovos);
        Assert.DoesNotContain(suffix, audits[2].DadosNovos, StringComparison.OrdinalIgnoreCase);
    }

    [Fact]
    public async Task ReactivationAsksForConfirmationWhenAnActiveDriverHasTheSameName()
    {
        var ct = TestContext.Current.CancellationToken;
        const string password = "Test-only-password-123!";
        var (_, email) = await CreateUserAsync(ProfileNames.TransportationDepartment, password);
        using var client = factory.CreateClient();
        await AuthenticateClientAsync(client, email, password);
        var name = $"José {Guid.NewGuid():N}";
        var driver = await AuthorizeAsync(client, name);
        await DeactivateAsync(client, driver.Id);
        var homonym = await AuthorizeAsync(client, name.ToUpperInvariant(), confirm: true);

        var warned = await client.PostAsync($"/institutional-drivers/{driver.Id}/reactivation", null, ct);
        await ConflictAssert.HasCodeAsync(warned, "institutional_driver_name_matches_active");
        Assert.Contains("Confirme", await ReadErrorAsync(warned, "possibleDuplicate"));

        var confirmed = await client.PostAsJsonAsync(
            $"/institutional-drivers/{driver.Id}/reactivation", new { confirmPossibleDuplicate = true }, ct);
        Assert.Equal(HttpStatusCode.NoContent, confirmed.StatusCode);
        using (var scope = factory.Services.CreateScope())
        {
            var dbContext = scope.ServiceProvider.GetRequiredService<ControleAcessoVeiculosDbContext>();
            var audit = await dbContext.Auditorias.AsNoTracking()
                .Where(item => item.Entidade == nameof(MotoristaInstitucional) && item.RegistroId == driver.Id)
                .OrderByDescending(item => item.Id).FirstAsync(ct);
            Assert.Contains("possibleDuplicateConfirmed", audit.DadosNovos);
        }

        // Only an active driver with the same name asks for confirmation.
        await DeactivateAsync(client, driver.Id);
        await DeactivateAsync(client, homonym.Id);
        Assert.Equal(HttpStatusCode.NoContent,
            (await client.PostAsync($"/institutional-drivers/{driver.Id}/reactivation", null, ct)).StatusCode);
    }

    [Fact]
    public async Task ReactivationRefusesInactivePersonAndUnknownDriver()
    {
        var ct = TestContext.Current.CancellationToken;
        const string password = "Test-only-password-123!";
        var (managerId, email) = await CreateUserAsync(ProfileNames.TransportationDepartment, password);
        using var client = factory.CreateClient();
        await AuthenticateClientAsync(client, email, password);
        var driver = await AuthorizeAsync(client, $"Motorista {Guid.NewGuid():N}");
        await DeactivateAsync(client, driver.Id);
        using var scope = factory.Services.CreateScope();
        var dbContext = scope.ServiceProvider.GetRequiredService<ControleAcessoVeiculosDbContext>();
        await dbContext.Database.ExecuteSqlAsync(
            $"UPDATE dbo.pessoas SET ativo = FALSE WHERE id = {driver.PersonId}", ct);

        var refused = await client.PostAsync($"/institutional-drivers/{driver.Id}/reactivation", null, ct);

        await ConflictAssert.HasCodeAsync(refused, "institutional_driver_person_inactive");
        Assert.Contains("pessoa está inativa", await ReadErrorAsync(refused, "driver"));
        Assert.Equal(HttpStatusCode.NotFound,
            (await client.PostAsync($"/institutional-drivers/{int.MaxValue}/reactivation", null, ct)).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest,
            (await client.PostAsync("/institutional-drivers/0/reactivation", null, ct)).StatusCode);

        // One authorization per person: a second one cannot exist beside the inactive one.
        dbContext.MotoristasInstitucionais.Add(
            new MotoristaInstitucional(driver.PersonId, managerId, DateTime.UtcNow));
        await Assert.ThrowsAsync<DbUpdateException>(() => dbContext.SaveChangesAsync(ct));
    }

    [Theory]
    [InlineData(ProfileNames.Doorman)]
    [InlineData(ProfileNames.SecurityGuard)]
    public async Task OperatorsCannotListOrReactivateInactiveDrivers(string profileName)
    {
        var ct = TestContext.Current.CancellationToken;
        const string password = "Test-only-password-123!";
        var (_, managerEmail) = await CreateUserAsync(ProfileNames.TransportationDepartment, password);
        using var manager = factory.CreateClient();
        await AuthenticateClientAsync(manager, managerEmail, password);
        var driver = await AuthorizeAsync(manager, $"Motorista {Guid.NewGuid():N}");
        await DeactivateAsync(manager, driver.Id);
        var (_, email) = await CreateUserAsync(profileName, password);
        using var client = factory.CreateClient();
        await AuthenticateClientAsync(client, email, password);
        using var anonymous = factory.CreateClient();
        var reactivation = $"/institutional-drivers/{driver.Id}/reactivation";

        Assert.Equal(HttpStatusCode.Forbidden, (await client.GetAsync("/institutional-drivers/inactive", ct)).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await client.PostAsync(reactivation, null, ct)).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await anonymous.GetAsync("/institutional-drivers/inactive", ct)).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await anonymous.PostAsync(reactivation, null, ct)).StatusCode);
        Assert.Contains((await manager.GetFromJsonAsync<List<DriverResponse>>("/institutional-drivers/inactive", ct))!,
            item => item.Id == driver.Id);
    }

    private static async Task<DriverResponse> AuthorizeAsync(
        HttpClient client, string name, string? documentNumber = null, bool confirm = false)
    {
        var response = await client.PostAsJsonAsync("/institutional-drivers", new
        {
            name,
            documentType = documentNumber is null ? null : "ID",
            documentNumber,
            confirmPossibleDuplicate = confirm
        }, TestContext.Current.CancellationToken);
        Assert.Equal(HttpStatusCode.Created, response.StatusCode);
        return (await response.Content.ReadFromJsonAsync<DriverResponse>(TestContext.Current.CancellationToken))!;
    }

    private static async Task DeactivateAsync(HttpClient client, int driverId) =>
        (await client.DeleteAsync($"/institutional-drivers/{driverId}", TestContext.Current.CancellationToken))
            .EnsureSuccessStatusCode();

    private static async Task<string> ReadErrorAsync(HttpResponseMessage response, string key)
    {
        using var body = System.Text.Json.JsonDocument.Parse(
            await response.Content.ReadAsStringAsync(TestContext.Current.CancellationToken));
        var error = Assert.Single(body.RootElement.GetProperty("errors").EnumerateObject());
        Assert.Equal(key, error.Name);
        return error.Value[0].GetString()!;
    }

    private async Task<int> SeedReturnedTripAsync(int personId, int userId)
    {
        using var scope = factory.Services.CreateScope();
        var dbContext = scope.ServiceProvider.GetRequiredService<ControleAcessoVeiculosDbContext>();
        var vehicle = new Veiculo(TestPlate.From(Guid.NewGuid().ToString("N")), "Van", null, true);
        dbContext.Veiculos.Add(vehicle);
        await dbContext.SaveChangesAsync(TestContext.Current.CancellationToken);
        var departure = DateTime.UtcNow.AddHours(-2);
        var usage = new UsoVeiculoInstitucional(
            vehicle.Id, personId, departure, 1000, "Itinerário fictício", userId);
        usage.RegistrarRetorno(departure.AddHours(1), 1010, userId);
        dbContext.UsosVeiculosInstitucionais.Add(usage);
        await dbContext.SaveChangesAsync(TestContext.Current.CancellationToken);
        return usage.Id;
    }

    [Fact]
    public async Task AuditFailureRollsBackDriverAuthorization()
    {
        const string password = "Test-only-password-123!";
        var (_, email) = await CreateUserAsync(
            ProfileNames.TransportationDepartment,
            password);
        using var client = factory.CreateClient();
        await AuthenticateClientAsync(client, email, password);
        var suffix = Guid.NewGuid().ToString("N")[..8];
        var documentNumber = $"RB{suffix}";
        await InstallRejectingAuditTriggerAsync();

        try
        {
            var response = await client.PostAsJsonAsync("/institutional-drivers", new
            {
                name = $"Motorista {suffix}",
                documentType = "ID",
                documentNumber
            }, cancellationToken: TestContext.Current.CancellationToken);
            Assert.Equal(HttpStatusCode.InternalServerError, response.StatusCode);
        }
        finally
        {
            await RemoveRejectingAuditTriggerAsync();
        }

        using var scope = factory.Services.CreateScope();
        var dbContext = scope.ServiceProvider.GetRequiredService<ControleAcessoVeiculosDbContext>();
        Assert.False(await dbContext.Pessoas.AnyAsync(item =>
            item.DocumentoNumero == documentNumber, cancellationToken: TestContext.Current.CancellationToken));
    }

    private async Task<(int UserId, string Email)> CreateUserAsync(
        string profileName,
        string password)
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
        var email = $"driver-{suffix}@example.test";
        var user = new Usuario(email, passwordHasher.Hash(password), person.Id, profile.Id);
        dbContext.Usuarios.Add(user);
        await dbContext.SaveChangesAsync();
        return (user.Id, email);
    }

    private static async Task AuthenticateClientAsync(
        HttpClient client,
        string email,
        string password)
    {
        var login = await client.PostAsJsonAsync("/auth/login", new { email, password });
        var body = await login.Content.ReadFromJsonAsync<LoginResponse>();
        login.EnsureSuccessStatusCode();
        Assert.NotNull(body);
        client.DefaultRequestHeaders.Authorization =
            new AuthenticationHeaderValue("Bearer", body.AccessToken);
    }

    private async Task InstallRejectingAuditTriggerAsync()
    {
        using var scope = factory.Services.CreateScope();
        var dbContext = scope.ServiceProvider.GetRequiredService<ControleAcessoVeiculosDbContext>();
        await dbContext.Database.ExecuteSqlRawAsync(
            """
            CREATE OR REPLACE FUNCTION dbo.reject_driver_authorization_audit()
            RETURNS trigger AS $function$
            BEGIN
                RAISE EXCEPTION 'forced integration test audit failure';
            END;
            $function$ LANGUAGE plpgsql;

            CREATE TRIGGER reject_driver_authorization_audit
            BEFORE INSERT ON dbo.auditorias
            FOR EACH ROW
            WHEN (NEW.entidade = 'MotoristaInstitucional')
            EXECUTE FUNCTION dbo.reject_driver_authorization_audit();
            """);
    }

    private async Task RemoveRejectingAuditTriggerAsync()
    {
        using var scope = factory.Services.CreateScope();
        var dbContext = scope.ServiceProvider.GetRequiredService<ControleAcessoVeiculosDbContext>();
        await dbContext.Database.ExecuteSqlRawAsync(
            """
            DROP TRIGGER IF EXISTS reject_driver_authorization_audit ON dbo.auditorias;
            DROP FUNCTION IF EXISTS dbo.reject_driver_authorization_audit();
            """);
    }

    private sealed record LoginResponse(string AccessToken, DateTime ExpiresAtUtc);

    private sealed record DriverResponse(
        int Id,
        int PersonId,
        string Name,
        DateTime AuthorizedAtUtc,
        int AuthorizedById,
        DateTime? UpdatedAtUtc,
        int? UpdatedById);
}
