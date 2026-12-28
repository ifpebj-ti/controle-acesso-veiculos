using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json;
using ControleAcessoVeiculos.Application.Authentication;
using ControleAcessoVeiculos.Application.Authorization;
using ControleAcessoVeiculos.Domain.Entities;
using ControleAcessoVeiculos.Infrastructure.Data;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;

namespace ControleAcessoVeiculos.IntegrationTests;

[Collection(IntegrationTestCollection.Name)]
public sealed class AdministrativeReportTests(ApiFactory factory)
{
    private const string Password = "Test-only-password-123!";

    [Fact]
    public async Task AdministratorCanReadEmptyReportsAndConsultationIsAudited()
    {
        var (administratorId, email) = await CreateUserAsync(ProfileNames.Administrator);
        using var client = factory.CreateClient();
        await AuthenticateClientAsync(client, email);

        var movementResponse = await client.GetAsync(
            "/reports/vehicle-movements?from=2001-01-01&to=2001-01-02",
            TestContext.Current.CancellationToken);
        var fleetResponse = await client.GetAsync(
            "/reports/institutional-fleet?from=2001-01-01&to=2001-01-02",
            TestContext.Current.CancellationToken);

        Assert.Equal(HttpStatusCode.OK, movementResponse.StatusCode);
        Assert.Equal(HttpStatusCode.OK, fleetResponse.StatusCode);

        var movement = await movementResponse.Content.ReadFromJsonAsync<ReportResponse>(
            cancellationToken: TestContext.Current.CancellationToken);
        var fleet = await fleetResponse.Content.ReadFromJsonAsync<ReportResponse>(
            cancellationToken: TestContext.Current.CancellationToken);
        Assert.NotNull(movement);
        Assert.NotNull(fleet);
        Assert.Empty(movement.Items);
        Assert.Empty(fleet.Items);
        Assert.Equal("America/Recife", movement.TimeZoneId);

        using var scope = factory.Services.CreateScope();
        var dbContext = scope.ServiceProvider
            .GetRequiredService<ControleAcessoVeiculosDbContext>();
        var auditCount = await dbContext.Auditorias.CountAsync(
            audit => audit.Entidade == "AdministrativeReport" &&
                audit.UsuarioId == administratorId,
            TestContext.Current.CancellationToken);
        Assert.Equal(2, auditCount);
    }

    [Fact]
    public async Task GoogleTransportCannotBypassExportConfirmationWithAnOldLocalPassword()
    {
        var ct = TestContext.Current.CancellationToken;
        var (userId, _) = await CreateUserAsync(ProfileNames.TransportationDepartment);
        using var scope = factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<ControleAcessoVeiculosDbContext>();
        var user = await db.Usuarios.SingleAsync(x => x.Id == userId, ct);
        user.VincularIdentidadeGoogle("fictitious-google-subject-" + Guid.NewGuid().ToString("N"), DateTime.UtcNow);
        await db.SaveChangesAsync(ct);
        var security = scope.ServiceProvider.GetRequiredService<ControleAcessoVeiculos.Application.AdministrativeReports.IAdministrativeReportExportSecurity>();
        var confirmation = await security.ConfirmLocalPasswordAsync(userId, user.VersaoCredencial, Password, ct);
        Assert.Equal(ControleAcessoVeiculos.Application.AdministrativeReports.AdministrativeReportExportConfirmationStatus.Unauthorized, confirmation.Status);
    }

    [Theory]
    [InlineData(ProfileNames.Doorman, "GET", "vehicle-movements")]
    [InlineData(ProfileNames.Doorman, "GET", "institutional-fleet")]
    [InlineData(ProfileNames.Doorman, "POST", "vehicle-movements/pdf")]
    [InlineData(ProfileNames.Doorman, "POST", "institutional-fleet/pdf")]
    [InlineData(ProfileNames.SecurityGuard, "GET", "vehicle-movements")]
    [InlineData(ProfileNames.SecurityGuard, "GET", "institutional-fleet")]
    [InlineData(ProfileNames.SecurityGuard, "POST", "vehicle-movements/pdf")]
    [InlineData(ProfileNames.SecurityGuard, "POST", "institutional-fleet/pdf")]
    [InlineData(ProfileNames.TransportationDepartment, "GET", "vehicle-movements")]
    [InlineData(ProfileNames.TransportationDepartment, "GET", "institutional-fleet")]
    [InlineData(ProfileNames.TransportationDepartment, "POST", "vehicle-movements/pdf")]
    [InlineData(ProfileNames.TransportationDepartment, "POST", "institutional-fleet/pdf")]
    public async Task ReportAuthorizationFollowsUpdatedProfileMatrix(
        string profileName,
        string method,
        string endpoint)
    {
        var (_, email) = await CreateUserAsync(profileName);
        using var client = factory.CreateClient();
        await AuthenticateClientAsync(client, email);
        using var request = new HttpRequestMessage(
            new HttpMethod(method),
            $"/reports/{endpoint}?from=2001-01-01&to=2001-01-02");
        if (method == "POST")
        {
            request.Content = JsonContent.Create(new
            {
                from = "2001-01-01",
                to = "2001-01-02",
                currentPassword = Password
            });
        }

        using var response = await client.SendAsync(
            request,
            TestContext.Current.CancellationToken);

        if (profileName == ProfileNames.TransportationDepartment)
        {
            Assert.Equal(HttpStatusCode.OK, response.StatusCode);
            if (method == "POST")
                Assert.Equal("application/pdf", response.Content.Headers.ContentType?.MediaType);
        }
        else
        {
            Assert.Equal(HttpStatusCode.Forbidden, response.StatusCode);
            Assert.NotEqual("application/pdf", response.Content.Headers.ContentType?.MediaType);
        }
    }

    [Fact]
    public async Task AdministratorCanExportEmptyPdfWithSafeHeadersAndAudit()
    {
        var (administratorId, email) = await CreateUserAsync(ProfileNames.Administrator);
        using var client = factory.CreateClient();
        await AuthenticateClientAsync(client, email);

        var response = await client.PostAsJsonAsync(
            "/reports/vehicle-movements/pdf",
            new
            {
                from = "2001-01-01",
                to = "2001-01-02",
                currentPassword = Password
            },
            TestContext.Current.CancellationToken);

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        Assert.Equal("application/pdf", response.Content.Headers.ContentType?.MediaType);
        Assert.True(response.Headers.CacheControl?.NoStore);
        Assert.Equal(
            "movimentacoes-veiculos-2001-01-01-a-2001-01-02.pdf",
            response.Content.Headers.ContentDisposition?.FileNameStar);
        var content = await response.Content.ReadAsByteArrayAsync(
            TestContext.Current.CancellationToken);
        Assert.True(content.Length > 100);
        Assert.Equal("%PDF-", System.Text.Encoding.ASCII.GetString(content, 0, 5));

        using var scope = factory.Services.CreateScope();
        var dbContext = scope.ServiceProvider
            .GetRequiredService<ControleAcessoVeiculosDbContext>();
        var audit = await dbContext.Auditorias
            .Where(item => item.Entidade == "AdministrativeReport" &&
                item.UsuarioId == administratorId &&
                item.Detalhes != null &&
                item.Detalhes.Contains("Export"))
            .OrderByDescending(item => item.Id)
            .FirstAsync(TestContext.Current.CancellationToken);
        Assert.Contains("VehicleMovements", audit.Detalhes, StringComparison.Ordinal);
        Assert.DoesNotContain(Password, audit.Detalhes, StringComparison.Ordinal);
    }

    [Theory]
    [InlineData(ProfileNames.Administrator)]
    [InlineData(ProfileNames.TransportationDepartment)]
    public async Task PdfExportRejectsWrongPasswordWithoutReturningAFile(string profileName)
    {
        var (administratorId, email) = await CreateUserAsync(profileName);
        using var client = factory.CreateClient();
        await AuthenticateClientAsync(client, email);

        var response = await client.PostAsJsonAsync(
            "/reports/institutional-fleet/pdf",
            new
            {
                from = "2001-01-01",
                to = "2001-01-02",
                currentPassword = "Wrong-test-password-123!"
            },
            TestContext.Current.CancellationToken);

        Assert.Equal(HttpStatusCode.Forbidden, response.StatusCode);
        Assert.NotEqual("application/pdf", response.Content.Headers.ContentType?.MediaType);
        var problem = await response.Content.ReadFromJsonAsync<ExportProblem>(
            cancellationToken: TestContext.Current.CancellationToken);
        Assert.Equal("report_export_reauthentication_failed", problem?.Code);

        using var scope = factory.Services.CreateScope();
        var dbContext = scope.ServiceProvider
            .GetRequiredService<ControleAcessoVeiculosDbContext>();
        var audit = await dbContext.Auditorias
            .Where(item => item.Entidade == "AdministrativeReport" &&
                item.UsuarioId == administratorId &&
                item.Detalhes != null &&
                item.Detalhes.Contains("Export"))
            .OrderByDescending(item => item.Id)
            .FirstAsync(TestContext.Current.CancellationToken);
        Assert.Contains("Failure", audit.Detalhes, StringComparison.Ordinal);
        Assert.DoesNotContain("Wrong-test-password-123!", audit.Detalhes,
            StringComparison.Ordinal);
    }

    [Fact]
    public async Task PdfExportRejectsAValidPasswordWhileAdministratorIsLocked()
    {
        var (administratorId, email) = await CreateUserAsync(ProfileNames.Administrator);
        using var client = factory.CreateClient();
        await AuthenticateClientAsync(client, email);

        using (var scope = factory.Services.CreateScope())
        {
            var dbContext = scope.ServiceProvider
                .GetRequiredService<ControleAcessoVeiculosDbContext>();
            var administrator = await dbContext.Usuarios.SingleAsync(
                user => user.Id == administratorId,
                TestContext.Current.CancellationToken);
            administrator.RegistrarTentativaFalha(
                DateTime.UtcNow,
                limiteTentativas: 1,
                TimeSpan.FromMinutes(5));
            await dbContext.SaveChangesAsync(TestContext.Current.CancellationToken);
        }

        var response = await client.PostAsJsonAsync(
            "/reports/vehicle-movements/pdf",
            new
            {
                from = "2001-01-01",
                to = "2001-01-02",
                currentPassword = Password
            },
            TestContext.Current.CancellationToken);

        Assert.Equal(HttpStatusCode.Forbidden, response.StatusCode);
        Assert.NotEqual("application/pdf", response.Content.Headers.ContentType?.MediaType);
    }

    [Theory]
    [InlineData("vehicle-movements")]
    [InlineData("institutional-fleet")]
    public async Task NumericStatusIsRefusedInsteadOfReturningAnEmptyReport(string report)
    {
        var (_, email) = await CreateUserAsync(ProfileNames.Administrator);
        using var client = factory.CreateClient();
        await AuthenticateClientAsync(client, email);

        foreach (var status in new[] { "99", "1" })
        {
            var response = await client.GetAsync(
                $"/reports/{report}?from=2026-01-01&to=2026-01-02&status={status}",
                TestContext.Current.CancellationToken);

            Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        }
    }

    [Fact]
    public async Task InvalidReportPeriodReturnsValidationProblemWithoutAudit()
    {
        var (administratorId, email) = await CreateUserAsync(ProfileNames.Administrator);
        using var client = factory.CreateClient();
        await AuthenticateClientAsync(client, email);

        var response = await client.GetAsync(
            "/reports/vehicle-movements?from=2026-01-01&to=2026-02-01",
            TestContext.Current.CancellationToken);

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        using var scope = factory.Services.CreateScope();
        var dbContext = scope.ServiceProvider
            .GetRequiredService<ControleAcessoVeiculosDbContext>();
        Assert.False(await dbContext.Auditorias.AnyAsync(
            audit => audit.Entidade == "AdministrativeReport" &&
                audit.UsuarioId == administratorId,
            TestContext.Current.CancellationToken));
    }

    [Fact]
    public async Task MovementReportResolvesCanonicalActorAndOmitsSensitiveDocument()
    {
        var actorName = $"Administrador Relatório {Guid.NewGuid():N}";
        var (administratorId, email) = await CreateUserAsync(
            ProfileNames.Administrator,
            actorName);
        var sensitiveDocument = $"DOC-{Guid.NewGuid():N}"[..20];

        using (var scope = factory.Services.CreateScope())
        {
            var dbContext = scope.ServiceProvider
                .GetRequiredService<ControleAcessoVeiculosDbContext>();
            var driver = new Pessoa(
                "Condutor de teste",
                "OUTRO",
                sensitiveDocument);
            var vehicle = new Veiculo(
                TestPlate.From(Guid.NewGuid().ToString("N")),
                "Automóvel",
                null,
                false);
            var category = new CategoriaAcesso($"Categoria {Guid.NewGuid():N}");
            dbContext.AddRange(driver, vehicle, category);
            await dbContext.SaveChangesAsync(TestContext.Current.CancellationToken);
            var accessRecord = new RegistroAcesso(
                vehicle.Id,
                driver.Id,
                category.Id,
                new DateTime(2002, 5, 10, 12, 0, 0, DateTimeKind.Utc),
                "Visita técnica",
                administratorId);
            accessRecord.RegistrarSaida(
                new DateTime(2002, 5, 10, 13, 0, 0, DateTimeKind.Utc),
                administratorId);
            dbContext.RegistrosAcesso.Add(accessRecord);
            await dbContext.SaveChangesAsync(TestContext.Current.CancellationToken);
        }

        using var client = factory.CreateClient();
        await AuthenticateClientAsync(client, email);
        var response = await client.GetAsync(
            "/reports/vehicle-movements?from=2002-05-10&to=2002-05-10",
            TestContext.Current.CancellationToken);
        var body = await response.Content.ReadAsStringAsync(
            TestContext.Current.CancellationToken);

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        Assert.Contains(actorName, body, StringComparison.Ordinal);
        Assert.Contains(ProfileNames.Administrator, body, StringComparison.Ordinal);
        Assert.DoesNotContain(sensitiveDocument, body, StringComparison.Ordinal);
    }

    [Fact]
    public async Task MovementPdfShowsOnlyTheMaskedDocumentAndTheQueryStaysWithoutIt()
    {
        var ct = TestContext.Current.CancellationToken;
        var (administratorId, email) = await CreateUserAsync(ProfileNames.Administrator);
        var documentNumber = Random.Shared.NextInt64(10_000_000_000, 99_999_999_999)
            .ToString(System.Globalization.CultureInfo.InvariantCulture);
        var plate = TestPlate.From(Guid.NewGuid().ToString("N"));

        using (var scope = factory.Services.CreateScope())
        {
            var dbContext = scope.ServiceProvider
                .GetRequiredService<ControleAcessoVeiculosDbContext>();
            var driver = new Pessoa("Condutor com documento fictício", "CPF", documentNumber);
            var driverWithoutDocument = new Pessoa("Condutor sem documento");
            var vehicle = new Veiculo(plate, "Automóvel", null, false);
            var category = new CategoriaAcesso($"Categoria {Guid.NewGuid():N}");
            dbContext.AddRange(driver, driverWithoutDocument, vehicle, category);
            await dbContext.SaveChangesAsync(ct);
            foreach (var (driverId, hour) in new[] { (driver.Id, 12), (driverWithoutDocument.Id, 15) })
            {
                var accessRecord = new RegistroAcesso(
                    vehicle.Id,
                    driverId,
                    category.Id,
                    new DateTime(2003, 8, 12, hour, 0, 0, DateTimeKind.Utc),
                    "Visita técnica",
                    administratorId);
                accessRecord.RegistrarSaida(
                    new DateTime(2003, 8, 12, hour + 1, 0, 0, DateTimeKind.Utc),
                    administratorId);
                dbContext.RegistrosAcesso.Add(accessRecord);
            }

            await dbContext.SaveChangesAsync(ct);
        }

        using var client = factory.CreateClient();
        await AuthenticateClientAsync(client, email);

        var json = await client.GetStringAsync(
            $"/reports/vehicle-movements?from=2003-08-12&to=2003-08-12&plate={plate}", ct);
        var export = await client.PostAsJsonAsync(
            "/reports/vehicle-movements/pdf",
            new { from = "2003-08-12", to = "2003-08-12", plate = plate.Insert(3, "-"), currentPassword = Password },
            ct);

        Assert.Equal(HttpStatusCode.OK, export.StatusCode);
        var text = string.Concat(
            PdfTextReader.ReadPages(await export.Content.ReadAsByteArrayAsync(ct)));
        Assert.Contains($"CPF****{documentNumber[^4..]}", text, StringComparison.Ordinal);
        Assert.Contains("CondutorsemdocumentoNãoinformadoAutomóvel", text, StringComparison.Ordinal);
        Assert.DoesNotContain(documentNumber[..^4], text, StringComparison.Ordinal);

        using var body = JsonDocument.Parse(json);
        Assert.Equal(2, body.RootElement.GetProperty("totalCount").GetInt32());
        Assert.DoesNotContain(
            body.RootElement.GetProperty("items")[0].EnumerateObject(),
            property => property.Name.Contains("document", StringComparison.OrdinalIgnoreCase));
        Assert.DoesNotContain("****", json, StringComparison.Ordinal);
        Assert.DoesNotContain(documentNumber, json, StringComparison.Ordinal);

        using var auditScope = factory.Services.CreateScope();
        var details = await auditScope.ServiceProvider
            .GetRequiredService<ControleAcessoVeiculosDbContext>().Auditorias
            .Where(item => item.Entidade == "AdministrativeReport" &&
                item.UsuarioId == administratorId)
            .Select(item => item.Detalhes)
            .ToListAsync(ct);
        Assert.Equal(2, details.Count);
        Assert.All(details, item =>
            Assert.DoesNotContain(documentNumber, item, StringComparison.Ordinal));
    }

    [Fact]
    public async Task MovementReportDoesNotPresentInternalIdentificationAsPlate()
    {
        var (administratorId, email) = await CreateUserAsync(ProfileNames.Administrator);
        var internalIdentification = $"INT-{Guid.NewGuid():N}"[..12].ToUpperInvariant();

        using (var scope = factory.Services.CreateScope())
        {
            var dbContext = scope.ServiceProvider
                .GetRequiredService<ControleAcessoVeiculosDbContext>();
            var driver = new Pessoa("Condutor sem placa");
            var vehicle = new Veiculo(null, "Trator", internalIdentification, false);
            var category = new CategoriaAcesso($"Categoria {Guid.NewGuid():N}");
            dbContext.AddRange(driver, vehicle, category);
            await dbContext.SaveChangesAsync(TestContext.Current.CancellationToken);
            // Keep this intentionally open record after historical summary fixtures so
            // the shared integration database cannot change their carry-over totals.
            dbContext.RegistrosAcesso.Add(new RegistroAcesso(
                vehicle.Id,
                driver.Id,
                category.Id,
                new DateTime(2098, 6, 10, 12, 0, 0, DateTimeKind.Utc),
                "Serviço autorizado",
                administratorId));
            await dbContext.SaveChangesAsync(TestContext.Current.CancellationToken);
        }

        using var client = factory.CreateClient();
        await AuthenticateClientAsync(client, email);
        var response = await client.GetAsync(
            "/reports/vehicle-movements?from=2098-06-10&to=2098-06-10",
            TestContext.Current.CancellationToken);
        using var body = JsonDocument.Parse(await response.Content.ReadAsStringAsync(
            TestContext.Current.CancellationToken));
        var item = body.RootElement.GetProperty("items")[0];

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        Assert.Equal(JsonValueKind.Null, item.GetProperty("plate").ValueKind);
        Assert.Equal(
            internalIdentification,
            item.GetProperty("vehicleIdentification").GetString());
    }

    private async Task<(int UserId, string Email)> CreateUserAsync(
        string profileName,
        string? personName = null)
    {
        using var scope = factory.Services.CreateScope();
        var dbContext = scope.ServiceProvider
            .GetRequiredService<ControleAcessoVeiculosDbContext>();
        var passwordHasher = scope.ServiceProvider
            .GetRequiredService<IPasswordHashService>();
        var profile = await dbContext.Perfis.SingleOrDefaultAsync(item => item.Nome == profileName);
        if (profile is null)
        {
            profile = new Perfil(
                profileName,
                "Perfil criado exclusivamente para teste de integração.");
            dbContext.Perfis.Add(profile);
        }

        var suffix = Guid.NewGuid().ToString("N");
        var person = new Pessoa(personName ?? $"Usuário Relatório {suffix}");
        dbContext.Pessoas.Add(person);
        await dbContext.SaveChangesAsync(TestContext.Current.CancellationToken);

        var email = $"report-{suffix}@example.test";
        var user = new Usuario(
            email,
            passwordHasher.Hash(Password),
            person.Id,
            profile.Id);
        dbContext.Usuarios.Add(user);
        await dbContext.SaveChangesAsync(TestContext.Current.CancellationToken);
        return (user.Id, email);
    }

    private static async Task AuthenticateClientAsync(HttpClient client, string email)
    {
        var response = await client.PostAsJsonAsync(
            "/auth/login",
            new { email, password = Password },
            TestContext.Current.CancellationToken);
        var login = await response.Content.ReadFromJsonAsync<LoginResponse>(
            cancellationToken: TestContext.Current.CancellationToken);
        response.EnsureSuccessStatusCode();
        Assert.NotNull(login);
        client.DefaultRequestHeaders.Authorization =
            new AuthenticationHeaderValue("Bearer", login.AccessToken);
    }

    private sealed record LoginResponse(string AccessToken);

    private sealed record ReportResponse(
        IReadOnlyList<object> Items,
        string TimeZoneId);

    private sealed record ExportProblem(string Code);
}
