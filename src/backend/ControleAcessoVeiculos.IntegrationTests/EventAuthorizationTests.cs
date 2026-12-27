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
public sealed class EventAuthorizationTests(ApiFactory factory)
{
    [Fact]
    public async Task ExplicitAllStatusPreservesServerPaginationAndLegacyActiveFilters()
    {
        const string password = "Test-only-password-123!";
        var (_, email) = await CreateUserAsync(ProfileNames.TransportationDepartment, password);
        using var client = factory.CreateClient();
        await AuthenticateClientAsync(client, email, password);
        var prefix = $"Status {Guid.NewGuid():N}";
        var starts = DateTimeOffset.UtcNow.AddDays(3);
        var ends = starts.AddHours(2);
        var expected = new List<int>();
        for (var i = 0; i < 3; i++)
        {
            using var response = await client.PostAsJsonAsync("/event-authorizations",
                Request($"{prefix} {i}", "Responsável fictício", TestPlate.From(Guid.NewGuid().ToString("N")), starts, ends),
                cancellationToken: TestContext.Current.CancellationToken);
            Assert.Equal(HttpStatusCode.Created, response.StatusCode);
            var row = await response.Content.ReadFromJsonAsync<EventAuthorizationResponse>(TestContext.Current.CancellationToken);
            Assert.NotNull(row);
            expected.Add(row.Id);
        }
        using var cancelled = await client.DeleteAsync($"/event-authorizations/{expected[1]}", TestContext.Current.CancellationToken);
        Assert.Equal(HttpStatusCode.NoContent, cancelled.StatusCode);
        var query = $"/event-authorizations?name={Uri.EscapeDataString(prefix)}"
            + $"&fromUtc={Uri.EscapeDataString(starts.AddHours(-1).ToString("O"))}"
            + $"&toUtc={Uri.EscapeDataString(ends.AddHours(1).ToString("O"))}";
        var observed = new List<EventAuthorizationResponse>();
        for (var page = 1; page <= 3; page++)
        {
            using var response = await client.GetAsync($"{query}&status=all&pageSize=1&page={page}", TestContext.Current.CancellationToken);
            Assert.Equal(HttpStatusCode.OK, response.StatusCode);
            var result = await response.Content.ReadFromJsonAsync<EventAuthorizationPage>(TestContext.Current.CancellationToken);
            Assert.NotNull(result);
            Assert.Equal(3, result.TotalCount);
            Assert.Equal(3, result.TotalPages);
            Assert.Equal(page, result.Page);
            observed.Add(Assert.Single(result.Items));
        }
        Assert.Equal(expected.Order(), observed.Select(row => row.Id).Order());
        Assert.Single(observed, row => !row.Active);
        foreach (var (filter, total, active) in new[] { ("", 2, true), ("&active=true", 2, true), ("&active=false", 1, false) })
        {
            using var response = await client.GetAsync(query + filter, TestContext.Current.CancellationToken);
            Assert.Equal(HttpStatusCode.OK, response.StatusCode);
            var result = await response.Content.ReadFromJsonAsync<EventAuthorizationPage>(TestContext.Current.CancellationToken);
            Assert.NotNull(result);
            Assert.Equal(total, result.TotalCount);
            Assert.All(result.Items, row => Assert.Equal(active, row.Active));
        }
    }

    [Theory]
    [InlineData("status=all&active=true")]
    [InlineData("status=all&active=false")]
    [InlineData("status=unknown")]
    [InlineData("status=")]
    public async Task AmbiguousOrInvalidEventStatusIsRejected(string query)
    {
        const string password = "Test-only-password-123!";
        var (_, email) = await CreateUserAsync(ProfileNames.TransportationDepartment, password);
        using var client = factory.CreateClient();
        await AuthenticateClientAsync(client, email, password);
        using var response = await client.GetAsync($"/event-authorizations?{query}", TestContext.Current.CancellationToken);
        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        Assert.Contains("status", await response.Content.ReadAsStringAsync(TestContext.Current.CancellationToken));
    }

    [Theory]
    [InlineData("%00")]
    [InlineData("Evento%00Teste")]
    public async Task EventSearchRejectsNullCharacter(string encodedName)
    {
        const string password = "Test-only-password-123!";
        var (_, email) = await CreateUserAsync(ProfileNames.TransportationDepartment, password);
        using var client = factory.CreateClient();
        await AuthenticateClientAsync(client, email, password);

        var response = await client.GetAsync(
            $"/event-authorizations?name={encodedName}", TestContext.Current.CancellationToken);

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        var json = await response.Content.ReadAsStringAsync(TestContext.Current.CancellationToken);
        Assert.Contains("name", json);
        Assert.DoesNotContain("Evento", json);
    }

    [Fact]
    public async Task TransportationCanManageAndDoormanCanReadEvent()
    {
        const string password = "Test-only-password-123!";
        var (managerId, managerEmail) = await CreateUserAsync(
            ProfileNames.TransportationDepartment,
            password);
        var (_, doormanEmail) = await CreateUserAsync(ProfileNames.Doorman, password);
        using var manager = factory.CreateClient();
        await AuthenticateClientAsync(manager, managerEmail, password);
        var suffix = Guid.NewGuid().ToString("N")[..8];
        var name = $"Jardim Digital {suffix}";
        var responsible = $"Coordenação {suffix}";
        var plate = TestPlate.From(suffix);
        var startsAtUtc = DateTimeOffset.UtcNow.AddDays(1);
        var endsAtUtc = startsAtUtc.AddDays(2);

        var createResponse = await manager.PostAsJsonAsync("/event-authorizations", Request(name, responsible, plate, startsAtUtc, endsAtUtc), cancellationToken: TestContext.Current.CancellationToken);
        var created = await createResponse.Content
            .ReadFromJsonAsync<EventAuthorizationResponse>(cancellationToken: TestContext.Current.CancellationToken);

        Assert.Equal(HttpStatusCode.Created, createResponse.StatusCode);
        Assert.NotNull(created);
        Assert.Equal(plate.ToUpperInvariant(), created.VehicleRules[0].Plate);
        Assert.Equal(3, created.VehicleRules[1].Quantity);
        Assert.Equal("eventos@example.test", created.ResponsibleContact);
        Assert.Equal("Interno", created.ParkingLocation);
        Assert.Equal(managerId, created.CreatedById);

        using var doorman = factory.CreateClient();
        await AuthenticateClientAsync(doorman, doormanEmail, password);
        var page = await doorman.GetFromJsonAsync<EventAuthorizationPage>($"/event-authorizations?name={Uri.EscapeDataString(name)}", cancellationToken: TestContext.Current.CancellationToken);
        Assert.Contains(page!.Items, item => item.Id == created.Id);

        var updatedName = $"Evento atualizado {suffix}";
        var updateResponse = await manager.PutAsJsonAsync($"/event-authorizations/{created.Id}", Request(updatedName, responsible, plate, startsAtUtc, endsAtUtc.AddDays(1)), cancellationToken: TestContext.Current.CancellationToken);
        var updated = await updateResponse.Content
            .ReadFromJsonAsync<EventAuthorizationResponse>(cancellationToken: TestContext.Current.CancellationToken);
        Assert.Equal(HttpStatusCode.OK, updateResponse.StatusCode);
        Assert.Equal(updatedName, updated!.Name);
        Assert.Equal(managerId, updated.UpdatedById);

        Assert.Equal(
            HttpStatusCode.NoContent,
            (await manager.DeleteAsync($"/event-authorizations/{created.Id}", TestContext.Current.CancellationToken)).StatusCode);
        await ConflictAssert.HasCodeAsync(
            await manager.DeleteAsync($"/event-authorizations/{created.Id}", TestContext.Current.CancellationToken),
            "event_authorization_cancelled");
        var cancelled = await doorman.GetFromJsonAsync<EventAuthorizationPage>($"/event-authorizations?name={Uri.EscapeDataString(updatedName)}&active=false", cancellationToken: TestContext.Current.CancellationToken);
        Assert.Contains(cancelled!.Items, item => item.Id == created.Id && !item.Active);

        using var scope = factory.Services.CreateScope();
        var dbContext = scope.ServiceProvider.GetRequiredService<ControleAcessoVeiculosDbContext>();
        var audits = await dbContext.Auditorias.AsNoTracking()
            .Where(audit => audit.Entidade == nameof(EventoAcesso) &&
                audit.RegistroId == created.Id)
            .OrderBy(audit => audit.Id)
            .ToListAsync(cancellationToken: TestContext.Current.CancellationToken);
        Assert.Equal(3, audits.Count);
        Assert.Equal(
            new[]
            {
                TipoAcaoAuditoria.Inclusao,
                TipoAcaoAuditoria.Alteracao,
                TipoAcaoAuditoria.Alteracao
            },
            audits.Select(audit => audit.TipoAcao));
        Assert.All(audits, audit => Assert.Equal(managerId, audit.UsuarioId));
        var auditContent = string.Join(
            ' ',
            audits.SelectMany(audit => new[]
            {
                audit.DadosAnteriores,
                audit.DadosNovos,
                audit.Detalhes
            }).Where(value => value is not null));
        Assert.DoesNotContain(name, auditContent, StringComparison.OrdinalIgnoreCase);
        Assert.DoesNotContain(responsible, auditContent, StringComparison.OrdinalIgnoreCase);
        Assert.DoesNotContain("eventos@example.test", auditContent, StringComparison.OrdinalIgnoreCase);
        Assert.DoesNotContain(plate, auditContent, StringComparison.OrdinalIgnoreCase);
    }

    [Theory]
    [InlineData(ProfileNames.Doorman)]
    [InlineData(ProfileNames.SecurityGuard)]
    [InlineData(ProfileNames.TransportationDepartment)]
    public async Task EventManagementFollowsUpdatedProfileMatrix(string profileName)
    {
        const string password = "Test-only-password-123!";
        var (_, email) = await CreateUserAsync(profileName, password);
        using var client = factory.CreateClient();
        await AuthenticateClientAsync(client, email, password);

        Assert.Equal(
            HttpStatusCode.OK,
            (await client.GetAsync("/event-authorizations", TestContext.Current.CancellationToken)).StatusCode);
        if (profileName == ProfileNames.TransportationDepartment)
        {
            var plate = TestPlate.From(Guid.NewGuid().ToString("N"));
            var created = await client.PostAsJsonAsync("/event-authorizations", Request(
                "Evento Fictício", "Responsável Fictício", plate,
                DateTimeOffset.UtcNow.AddDays(1), DateTimeOffset.UtcNow.AddDays(2)), TestContext.Current.CancellationToken);
            Assert.Equal(HttpStatusCode.Created, created.StatusCode);
            using var json = System.Text.Json.JsonDocument.Parse(await created.Content.ReadAsStringAsync(TestContext.Current.CancellationToken));
            var id = json.RootElement.GetProperty("id").GetInt32();
            Assert.Equal(HttpStatusCode.OK, (await client.PutAsJsonAsync($"/event-authorizations/{id}", Request(
                "Evento Fictício Atualizado", "Responsável Fictício", plate,
                DateTimeOffset.UtcNow.AddDays(1), DateTimeOffset.UtcNow.AddDays(2)), TestContext.Current.CancellationToken)).StatusCode);
            Assert.Equal(HttpStatusCode.NoContent, (await client.DeleteAsync($"/event-authorizations/{id}", TestContext.Current.CancellationToken)).StatusCode);
            return;
        }
        Assert.Equal(
            HttpStatusCode.Forbidden,
            (await client.PostAsJsonAsync("/event-authorizations", Request(
                    "Evento",
                    "Responsável",
                    "ABC1D23",
                    DateTimeOffset.UtcNow.AddDays(1),
                    DateTimeOffset.UtcNow.AddDays(2)), cancellationToken: TestContext.Current.CancellationToken)).StatusCode);
        Assert.Equal(
            HttpStatusCode.Forbidden,
            (await client.PutAsJsonAsync("/event-authorizations/1", Request(
                    "Evento",
                    "Responsável",
                    "ABC1D23",
                    DateTimeOffset.UtcNow.AddDays(1),
                    DateTimeOffset.UtcNow.AddDays(2)), cancellationToken: TestContext.Current.CancellationToken)).StatusCode);
        Assert.Equal(
            HttpStatusCode.Forbidden,
            (await client.DeleteAsync("/event-authorizations/1", TestContext.Current.CancellationToken)).StatusCode);
    }

    [Fact]
    public async Task AnonymousAccessIsRejectedAndTransportationReachesValidation()
    {
        const string password = "Test-only-password-123!";
        using var anonymous = factory.CreateClient();
        Assert.Equal(
            HttpStatusCode.Unauthorized,
            (await anonymous.GetAsync("/event-authorizations", TestContext.Current.CancellationToken)).StatusCode);

        var (_, managerEmail) = await CreateUserAsync(
            ProfileNames.TransportationDepartment,
            password);
        using var manager = factory.CreateClient();
        await AuthenticateClientAsync(manager, managerEmail, password);
        Assert.Equal(
            HttpStatusCode.OK,
            (await manager.GetAsync("/event-authorizations", TestContext.Current.CancellationToken)).StatusCode);

        var managerInvalid = await manager.PostAsJsonAsync("/event-authorizations", new
        {
            name = " ",
            responsible = " ",
            startsAtUtc = DateTimeOffset.UtcNow.AddDays(2),
            endsAtUtc = DateTimeOffset.UtcNow.AddDays(1),
            area = " ",
            overnightAllowed = false,
            vehicleRules = Array.Empty<object>()
        }, cancellationToken: TestContext.Current.CancellationToken);
        Assert.Equal(HttpStatusCode.BadRequest, managerInvalid.StatusCode);

        var invalidPlate = await manager.PostAsJsonAsync(
            "/event-authorizations",
            Request(
                "Evento com placa inválida",
                "Responsável de teste",
                "777777",
                DateTimeOffset.UtcNow.AddDays(1),
                DateTimeOffset.UtcNow.AddDays(2)),
            TestContext.Current.CancellationToken);
        Assert.Equal(HttpStatusCode.BadRequest, invalidPlate.StatusCode);
    }

    [Fact]
    public async Task AuditFailureRollsBackEventCreation()
    {
        const string password = "Test-only-password-123!";
        var (_, email) = await CreateUserAsync(
            ProfileNames.TransportationDepartment,
            password);
        using var client = factory.CreateClient();
        await AuthenticateClientAsync(client, email, password);
        var suffix = Guid.NewGuid().ToString("N")[..8];
        var name = $"Rollback {suffix}";
        await InstallRejectingAuditTriggerAsync();

        try
        {
            var response = await client.PostAsJsonAsync("/event-authorizations", Request(
                    name,
                    "Responsável de teste",
                    TestPlate.From(suffix),
                    DateTimeOffset.UtcNow.AddDays(1),
                    DateTimeOffset.UtcNow.AddDays(2)), cancellationToken: TestContext.Current.CancellationToken);
            Assert.Equal(HttpStatusCode.InternalServerError, response.StatusCode);
        }
        finally
        {
            await RemoveRejectingAuditTriggerAsync();
        }

        using var scope = factory.Services.CreateScope();
        var dbContext = scope.ServiceProvider.GetRequiredService<ControleAcessoVeiculosDbContext>();
        Assert.False(await dbContext.EventosAcesso.AnyAsync(entity => entity.Nome == name, cancellationToken: TestContext.Current.CancellationToken));
    }

    private static object Request(
        string name,
        string responsible,
        string plate,
        DateTimeOffset startsAtUtc,
        DateTimeOffset endsAtUtc) =>
        new
        {
            name,
            responsible,
            responsibleContact = "eventos@example.test",
            startsAtUtc,
            endsAtUtc,
            area = "Pátio central",
            overnightAllowed = true,
            parkingLocation = "Interno",
            notes = "Observação operacional",
            vehicleRules = new object[]
            {
                new { vehicleType = "Automóvel", quantity = 1, plate },
                new { vehicleType = "Ônibus", quantity = 3, plate = (string?)null }
            }
        };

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
        var email = $"event-{suffix}@example.test";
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
            CREATE OR REPLACE FUNCTION dbo.reject_event_authorization_audit()
            RETURNS trigger AS $function$
            BEGIN
                RAISE EXCEPTION 'forced integration test audit failure';
            END;
            $function$ LANGUAGE plpgsql;

            CREATE TRIGGER reject_event_authorization_audit
            BEFORE INSERT ON dbo.auditorias
            FOR EACH ROW
            WHEN (NEW.entidade = 'EventoAcesso')
            EXECUTE FUNCTION dbo.reject_event_authorization_audit();
            """);
    }

    private async Task RemoveRejectingAuditTriggerAsync()
    {
        using var scope = factory.Services.CreateScope();
        var dbContext = scope.ServiceProvider.GetRequiredService<ControleAcessoVeiculosDbContext>();
        await dbContext.Database.ExecuteSqlRawAsync(
            """
            DROP TRIGGER IF EXISTS reject_event_authorization_audit ON dbo.auditorias;
            DROP FUNCTION IF EXISTS dbo.reject_event_authorization_audit();
            """);
    }

    private sealed record LoginResponse(string AccessToken, DateTime ExpiresAtUtc);

    private sealed record EventVehicleRuleResponse(
        int Id,
        string VehicleType,
        int Quantity,
        string? Plate);

    private sealed record EventAuthorizationResponse(
        int Id,
        string Name,
        string Responsible,
        string? ResponsibleContact,
        DateTime StartsAtUtc,
        DateTime EndsAtUtc,
        string Area,
        bool OvernightAllowed,
        string ParkingLocation,
        string? Notes,
        bool Active,
        int CreatedById,
        DateTime CreatedAtUtc,
        int? UpdatedById,
        DateTime? UpdatedAtUtc,
        IReadOnlyList<EventVehicleRuleResponse> VehicleRules);

    private sealed record EventAuthorizationPage(
        IReadOnlyList<EventAuthorizationResponse> Items,
        int Page,
        int PageSize,
        int TotalCount,
        int TotalPages);
}
