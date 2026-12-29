using System.IdentityModel.Tokens.Jwt;
using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Security.Claims;
using System.Security.Cryptography;
using System.Text.Json;
using ControleAcessoVeiculos.Application.AdministrativeReports;
using ControleAcessoVeiculos.Application.Authentication;
using ControleAcessoVeiculos.Application.Authorization;
using ControleAcessoVeiculos.Domain.Entities;
using ControleAcessoVeiculos.Domain.Enums;
using ControleAcessoVeiculos.Infrastructure.AdministrativeReports;
using ControleAcessoVeiculos.Infrastructure.Data;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.AspNetCore.WebUtilities;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.IdentityModel.Tokens;

namespace ControleAcessoVeiculos.IntegrationTests;

[Collection(IntegrationTestCollection.Name)]
public sealed class ReportExportGoogleConfirmationTests : IDisposable
{
    private const string Password = "Test-only-password-123!";
    private const string Movements = "vehicle-movements";
    private const string Fleet = "institutional-fleet";
    private const string DriverFilter = "Condutor Filtro Ficticio";
    private const string Required = "report_export_confirmation_required";

    private readonly RSA rsa = RSA.Create(2048);
    private readonly RsaSecurityKey key;
    private readonly FakeGoogleTokenHandler google = new();
    private readonly OffsetClock clock = new();
    private readonly ApiFactory baseFactory;
    private readonly WebApplicationFactory<Program> factory;

    public ReportExportGoogleConfirmationTests(ApiFactory baseFactory)
    {
        this.baseFactory = baseFactory;
        key = new RsaSecurityKey(rsa) { KeyId = "fictional-provider-key" };
        factory = CreateFactory();
    }

    public void Dispose()
    {
        factory.Dispose();
        google.Dispose();
        rsa.Dispose();
    }

    [Theory]
    [InlineData(Movements)]
    [InlineData(Fleet)]
    public async Task ConfirmedPassExportsOnceWithoutTouchingTheSession(string report)
    {
        var account = await CreateGoogleAccountAsync();
        using var client = CreateClient(account);
        baseFactory.RequestLogs.Clear();

        var url = await StartAsync(client, report);
        var query = QueryHelpers.ParseQuery(new Uri(url).Query);
        Assert.Equal("select_account", query["prompt"].ToString());
        Assert.Equal("https://localhost/signin-google", query["redirect_uri"].ToString());
        Assert.DoesNotContain("Condutor", Uri.UnescapeDataString(url), StringComparison.OrdinalIgnoreCase);
        Assert.DoesNotContain(account.Email, Uri.UnescapeDataString(url), StringComparison.OrdinalIgnoreCase);
        await AssertRefusedAsync(client, report, Required);

        using var callback = await CompleteAsync(client, url, account.Subject);
        AssertReturned(callback, "confirmed");
        var state = await ReadStateAsync(client);
        Assert.Equal("google", state.GetProperty("method").GetString());
        Assert.Equal("confirmed", state.GetProperty("status").GetString());
        Assert.Equal(report, state.GetProperty("request").GetProperty("report").GetString());
        Assert.Equal(DriverFilter, state.GetProperty("request").GetProperty("driverName").GetString());

        using var export = await ExportAsync(client, report);
        Assert.Equal(HttpStatusCode.OK, export.StatusCode);
        Assert.Equal("application/pdf", export.Content.Headers.ContentType?.MediaType);
        Assert.True(export.Headers.CacheControl?.NoStore);
        await AssertRefusedAsync(client, report, Required);

        // The callback cannot be replayed, and the login completion finds no identity to use.
        using var replay = await client.GetAsync(CallbackUrl(url), Ct);
        AssertReturned(replay, "failed");
        using var login = await client.GetAsync("/auth/google/complete", Ct);
        Assert.Equal("/login?status=denied", login.Headers.Location?.OriginalString);
        await AssertRefusedAsync(client, report, Required);

        await using var scope = factory.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<ControleAcessoVeiculosDbContext>();
        var session = Assert.Single(await db.SessoesAutenticacao.AsNoTracking()
            .Where(item => item.UsuarioId == account.Id).ToListAsync(Ct));
        Assert.Null(session.RevogadaEm);
        var audits = await db.Auditorias.AsNoTracking()
            .Where(item => item.UsuarioId == account.Id).ToListAsync(Ct);
        Assert.Single(audits, item => item.Detalhes!.Contains("\"ExportConfirmation\"", StringComparison.Ordinal) &&
            item.Detalhes.Contains("\"Confirmed\"", StringComparison.Ordinal));
        var recorded = string.Join('\n', audits.Select(item => item.Detalhes + item.DadosNovos)
            .Concat(baseFactory.RequestLogs.Messages));
        Assert.DoesNotContain("Condutor", recorded, StringComparison.OrdinalIgnoreCase);
        Assert.DoesNotContain(account.Subject, recorded, StringComparison.Ordinal);
        Assert.DoesNotContain(account.Email, recorded, StringComparison.OrdinalIgnoreCase);
        Assert.DoesNotContain(google.IdToken, recorded, StringComparison.Ordinal);
    }

    [Fact]
    public async Task DifferentGoogleAccountIsRefusedAndNeverLinked()
    {
        var account = await CreateGoogleAccountAsync();
        var other = await CreateGoogleAccountAsync();
        using var client = CreateClient(account);
        var url = await StartAsync(client);

        // Even with the same e-mail, only the linked subject confirms.
        using var callback = await CompleteAsync(client, url, other.Subject, account.Email);

        AssertReturned(callback, "wrong-account");
        await AssertRefusedAsync(client, Movements, "report_export_confirmation_wrong_account");
        await using var scope = factory.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<ControleAcessoVeiculosDbContext>();
        Assert.Equal(account.Subject, (await db.Usuarios.AsNoTracking().SingleAsync(x => x.Id == account.Id, Ct)).GoogleSubject);
        Assert.Equal(1, await db.SessoesAutenticacao.CountAsync(x => x.UsuarioId == account.Id, Ct));
        Assert.Equal(1, await db.SessoesAutenticacao.CountAsync(x => x.UsuarioId == other.Id, Ct));
    }

    [Fact]
    public async Task CancelledPassIsRefusedUntilANewOneIsConfirmed()
    {
        var account = await CreateGoogleAccountAsync();
        using var client = CreateClient(account);
        var url = await StartAsync(client);

        using var callback = await client.GetAsync(CallbackUrl(url, "error", "access_denied"), Ct);
        AssertReturned(callback, "cancelled");
        await AssertRefusedAsync(client, Movements, "report_export_confirmation_cancelled");

        using var retry = await CompleteAsync(client, await StartAsync(client), account.Subject);
        AssertReturned(retry, "confirmed");
    }

    [Fact]
    public async Task UnverifiedEmailAndProviderErrorsFailClosed()
    {
        var account = await CreateGoogleAccountAsync();
        using var client = CreateClient(account);

        using var unverified = await CompleteAsync(
            client, await StartAsync(client), account.Subject, emailVerified: false);
        AssertReturned(unverified, "failed");
        await AssertRefusedAsync(client, Movements, Required);

        var url = await StartAsync(client);
        using var error = await client.GetAsync(CallbackUrl(url, "error", "server_error"), Ct);
        AssertReturned(error, "failed");
        await AssertRefusedAsync(client, Movements, Required);
    }

    [Fact]
    public async Task PassAndConfirmationExpire()
    {
        var account = await CreateGoogleAccountAsync();
        using var client = CreateClient(account);

        var late = await StartAsync(client);
        clock.Offset += ReportExportConfirmationStore.PassLifetime;
        using var lateCallback = await CompleteAsync(client, late, account.Subject);
        AssertReturned(lateCallback, "expired");
        await AssertRefusedAsync(client, Movements, "report_export_confirmation_expired");

        using var callback = await CompleteAsync(client, await StartAsync(client), account.Subject);
        AssertReturned(callback, "confirmed");
        clock.Offset += ReportExportConfirmationStore.UseLifetime;
        await AssertRefusedAsync(client, Movements, "report_export_confirmation_expired");
    }

    [Fact]
    public async Task ConfirmationIsValidOnlyForTheSameReportFiltersAndSession()
    {
        var account = await CreateGoogleAccountAsync();
        using var client = CreateClient(account);
        using var otherSession = CreateClient(await AddSessionAsync(account));
        using var callback = await CompleteAsync(client, await StartAsync(client), account.Subject);
        AssertReturned(callback, "confirmed");

        await AssertRefusedAsync(client, Fleet, Required);
        await AssertRefusedAsync(client, Movements, Required, to: "2001-01-03");
        await AssertRefusedAsync(client, Movements, Required, driverName: "Outro Condutor");
        await AssertRefusedAsync(otherSession, Movements, Required);

        // Surrounding spaces are normalized in both steps.
        using var export = await ExportAsync(client, Movements, driverName: $" {DriverFilter} ");
        Assert.Equal(HttpStatusCode.OK, export.StatusCode);
    }

    [Fact]
    public async Task ConcurrentExportsProduceOnePdf()
    {
        var account = await CreateGoogleAccountAsync();
        using var client = CreateClient(account);
        using var callback = await CompleteAsync(client, await StartAsync(client), account.Subject);

        var responses = await Task.WhenAll(Enumerable.Range(0, 5).Select(_ => ExportAsync(client, Movements)));

        Assert.Single(responses, response => response.StatusCode == HttpStatusCode.OK);
        Assert.Equal(4, responses.Count(response => response.StatusCode == HttpStatusCode.Forbidden));
        Array.ForEach(responses, response => response.Dispose());
    }

    [Fact]
    public async Task GenerationFailureAfterConsumptionRequiresANewConfirmation()
    {
        using var failing = CreateFactory(services =>
            services.AddSingleton<IAdministrativeReportPdfRenderer, FailingRenderer>());
        var account = await CreateGoogleAccountAsync();
        using var client = CreateClient(account, failing);
        using var callback = await CompleteAsync(client, await StartAsync(client), account.Subject);
        AssertReturned(callback, "confirmed");

        using var failed = await ExportAsync(client, Movements);
        Assert.Equal(HttpStatusCode.ServiceUnavailable, failed.StatusCode);
        await AssertRefusedAsync(client, Movements, Required);
    }

    [Theory]
    [InlineData("profile", HttpStatusCode.Forbidden)]
    [InlineData("deactivated", HttpStatusCode.Unauthorized)]
    [InlineData("session", HttpStatusCode.Unauthorized)]
    [InlineData("credential", HttpStatusCode.Unauthorized)]
    public async Task RevokedAccessStopsBothThePassAndTheExport(string change, HttpStatusCode expected)
    {
        var pendingAccount = await CreateGoogleAccountAsync();
        using var pendingClient = CreateClient(pendingAccount);
        var pendingUrl = await StartAsync(pendingClient);
        await RevokeAsync(pendingAccount.Id, change);
        using var pendingCallback = await CompleteAsync(pendingClient, pendingUrl, pendingAccount.Subject);
        AssertReturned(pendingCallback, "failed");

        var account = await CreateGoogleAccountAsync();
        using var client = CreateClient(account);
        using var callback = await CompleteAsync(client, await StartAsync(client), account.Subject);
        AssertReturned(callback, "confirmed");
        await RevokeAsync(account.Id, change);
        using var export = await ExportAsync(client, Movements);
        Assert.Equal(expected, export.StatusCode);

        // The same check runs again at consumption, after the bearer token was accepted.
        await using var scope = factory.Services.CreateAsyncScope();
        var services = scope.ServiceProvider;
        var (request, _) = services.GetRequiredService<AdministrativeReportService>()
            .PrepareVehicleMovementExport(new(new(2001, 1, 1), new(2001, 1, 2), DriverName: DriverFilter));
        var consumed = await services.GetRequiredService<IAdministrativeReportExportSecurity>()
            .ConsumeGoogleConfirmationAsync(account.Session, request!, Ct);
        Assert.Equal(AdministrativeReportExportConfirmationStatus.Unauthorized, consumed.Status);
        Assert.Null(consumed.GoogleState);
        Assert.Equal(
            ReportExportConfirmationState.Confirmed,
            services.GetRequiredService<ReportExportConfirmationStore>().Find(account.Session)!.State);
    }

    [Fact]
    public async Task PassFinishedInAnotherBrowserDoesNotConfirm()
    {
        var account = await CreateGoogleAccountAsync();
        using var client = CreateClient(account);
        using var otherBrowser = factory.CreateClient(Options);
        var url = await StartAsync(client);

        using var callback = await CompleteAsync(otherBrowser, url, account.Subject);

        AssertReturned(callback, "failed");
        Assert.Equal("pending", (await ReadStateAsync(client)).GetProperty("status").GetString());
        await AssertRefusedAsync(client, Movements, Required);
    }

    [Fact]
    public async Task LoginDoesNotConfirmAPendingExport()
    {
        var account = await CreateGoogleAccountAsync();
        using var client = CreateClient(account);
        await StartAsync(client);
        using var start = await client.GetAsync("/auth/google/start", Ct);

        using var callback = await CompleteAsync(client, start.Headers.Location!.OriginalString, account.Subject);
        Assert.Equal("/auth/google/complete", callback.Headers.Location?.OriginalString);
        using var login = await client.GetAsync("/auth/google/complete", Ct);

        Assert.Equal("/login?status=success", login.Headers.Location?.OriginalString);
        Assert.Equal("pending", (await ReadStateAsync(client)).GetProperty("status").GetString());
        await AssertRefusedAsync(client, Movements, Required);
    }

    [Fact]
    public async Task PasswordAccountsKeepThePasswordConfirmation()
    {
        var administrator = await CreatePasswordAccountAsync(ProfileNames.Administrator);
        using var client = CreateClient(administrator);

        using var start = await client.PostAsJsonAsync($"/reports/{Movements}/pdf/confirmation", Filters(), Ct);
        Assert.Equal(HttpStatusCode.Conflict, start.StatusCode);
        Assert.Equal("report_export_google_confirmation_unavailable", await ReadCodeAsync(start));
        Assert.Equal("password", (await ReadStateAsync(client)).GetProperty("method").GetString());
        using var missing = await ExportAsync(client, Movements);
        Assert.Equal(HttpStatusCode.BadRequest, missing.StatusCode);
        Assert.Contains("currentPassword", await missing.Content.ReadAsStringAsync(Ct), StringComparison.Ordinal);
        await AssertRefusedAsync(client, Movements, "report_export_reauthentication_failed", password: "Wrong-test-password-1!");
        using var export = await ExportAsync(client, Movements, password: Password);
        Assert.Equal(HttpStatusCode.OK, export.StatusCode);
    }

    [Theory]
    [InlineData(ProfileNames.Doorman)]
    [InlineData(ProfileNames.SecurityGuard)]
    public async Task GatehouseProfilesCannotUseTheConfirmation(string profile)
    {
        using var client = CreateClient(await CreateGoogleAccountAsync(profile));

        foreach (var report in new[] { Movements, Fleet })
        {
            using var start = await client.PostAsJsonAsync($"/reports/{report}/pdf/confirmation", Filters(), Ct);
            Assert.Equal(HttpStatusCode.Forbidden, start.StatusCode);
            using var export = await ExportAsync(client, report);
            Assert.Equal(HttpStatusCode.Forbidden, export.StatusCode);
        }

        using var state = await client.GetAsync("/reports/pdf-confirmation", Ct);
        Assert.Equal(HttpStatusCode.Forbidden, state.StatusCode);
    }

    [Fact]
    public async Task CookiesAloneCannotStartAConfirmation()
    {
        using var client = factory.CreateClient(Options);
        using var request = new HttpRequestMessage(HttpMethod.Post, $"/reports/{Movements}/pdf/confirmation")
        {
            Content = JsonContent.Create(Filters())
        };
        request.Headers.Add("Origin", "https://untrusted.example.test");
        request.Headers.Add("Cookie", "cav_refresh=fictional-refresh-token");

        using var response = await client.SendAsync(request, Ct);

        Assert.Equal(HttpStatusCode.Unauthorized, response.StatusCode);
        Assert.False(response.Headers.Contains("Access-Control-Allow-Origin"));
        Assert.False(response.Headers.Contains("Set-Cookie"));
    }

    [Fact]
    public async Task InvalidFiltersDoNotStartAPass()
    {
        using var client = CreateClient(await CreateGoogleAccountAsync());
        using var response = await client.PostAsJsonAsync(
            $"/reports/{Movements}/pdf/confirmation", Filters(to: "2001-03-01"), Ct);

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        Assert.Equal("none", (await ReadStateAsync(client)).GetProperty("status").GetString());
    }

    [Fact]
    public async Task ReportAboveTheLimitIsRefusedBeforeThePass()
    {
        using var crowded = CreateFactory(services =>
            services.AddScoped<IAdministrativeReportStore>(provider => new StubReportStore(
                ActivatorUtilities.CreateInstance<AdministrativeReportStore>(provider))
            { TotalCount = 1001 }));
        using var client = CreateClient(await CreateGoogleAccountAsync(), crowded);

        foreach (var report in new[] { Movements, Fleet })
        {
            using var response = await client.PostAsJsonAsync($"/reports/{report}/pdf/confirmation", Filters(), Ct);
            Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
            Assert.Contains("1000 registros", await response.Content.ReadAsStringAsync(Ct), StringComparison.Ordinal);
        }

        Assert.Equal("none", (await ReadStateAsync(client)).GetProperty("status").GetString());
    }

    [Fact]
    public async Task DatabaseFailureDuringTheReturnStillBringsThePersonBack()
    {
        using var unavailable = CreateFactory(services =>
            services.AddScoped<IAdministrativeReportStore>(provider => new StubReportStore(
                ActivatorUtilities.CreateInstance<AdministrativeReportStore>(provider))
            {
                ConfirmationFailure = new InvalidOperationException("transient failure", new TimeoutException())
            }));
        var account = await CreateGoogleAccountAsync();
        using var client = CreateClient(account, unavailable);

        using var callback = await CompleteAsync(client, await StartAsync(client), account.Subject);

        AssertReturned(callback, "failed");
        await AssertRefusedAsync(client, Movements, Required);
    }

    private static CancellationToken Ct => TestContext.Current.CancellationToken;

    private static WebApplicationFactoryClientOptions Options => new()
    {
        BaseAddress = new Uri("https://localhost"),
        AllowAutoRedirect = false
    };

    private WebApplicationFactory<Program> CreateFactory(Action<IServiceCollection>? configure = null) =>
        baseFactory.WithWebHostBuilder(builder =>
        {
            builder.UseSetting("RateLimiting:PasswordChangePermitLimit", "10000");
            builder.UseSetting("Authentication:Google:Enabled", "true");
            builder.UseSetting("Authentication:Google:ClientId", "fictional-client");
            builder.UseSetting("Authentication:Google:ClientSecret", "fictional-client-secret");
            builder.ConfigureServices(services =>
            {
                FakeGoogleProvider.Configure(services, key, google);
                services.AddSingleton<TimeProvider>(clock);
                configure?.Invoke(services);
            });
        });

    private HttpClient CreateClient(Account account, WebApplicationFactory<Program>? source = null)
    {
        var client = (source ?? factory).CreateClient(Options);
        client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", account.Token);
        return client;
    }

    private static object Filters(
        string to = "2001-01-02", string driverName = DriverFilter, string? password = null) =>
        new { from = "2001-01-01", to, driverName, currentPassword = password };

    private static async Task<string> StartAsync(HttpClient client, string report = Movements)
    {
        using var response = await client.PostAsJsonAsync($"/reports/{report}/pdf/confirmation", Filters(), Ct);
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        Assert.Null(response.Headers.Location);
        Assert.True(response.Headers.CacheControl?.NoStore);
        var body = await response.Content.ReadFromJsonAsync<JsonElement>(Ct);
        return body.GetProperty("authorizationUrl").GetString()!;
    }

    private static string CallbackUrl(string url, string name = "code", string value = "fictional-code") =>
        QueryHelpers.AddQueryString("/signin-google", new Dictionary<string, string?>
        {
            [name] = value,
            ["state"] = QueryHelpers.ParseQuery(new Uri(url).Query)["state"].ToString()
        });

    private async Task<HttpResponseMessage> CompleteAsync(
        HttpClient client,
        string url,
        string subject,
        string email = "operator@example.test",
        bool emailVerified = true)
    {
        var query = QueryHelpers.ParseQuery(new Uri(url).Query);
        google.CodeChallenge = query["code_challenge"].ToString();
        var now = DateTime.UtcNow;
        google.IdToken = new JwtSecurityTokenHandler().WriteToken(new JwtSecurityToken(
            "https://provider.example.test",
            "fictional-client",
            [
                new Claim("sub", subject),
                new Claim("email", email),
                new Claim("email_verified", emailVerified ? "true" : "false", ClaimValueTypes.Boolean),
                new Claim("nonce", query["nonce"].ToString()),
                new Claim("iat", EpochTime.GetIntDate(now).ToString(System.Globalization.CultureInfo.InvariantCulture), ClaimValueTypes.Integer64)
            ],
            now.AddMinutes(-1),
            now.AddMinutes(5),
            new SigningCredentials(key, SecurityAlgorithms.RsaSha256)));
        return await client.GetAsync(CallbackUrl(url), Ct);
    }

    private static void AssertReturned(HttpResponseMessage response, string status)
    {
        Assert.Equal(HttpStatusCode.Redirect, response.StatusCode);
        Assert.Equal($"/relatorios?exportStatus={status}", response.Headers.Location?.OriginalString);
        Assert.True(response.Headers.CacheControl?.NoStore);
        var cookies = response.Headers.TryGetValues("Set-Cookie", out var values) ? values : [];
        Assert.DoesNotContain(cookies, cookie =>
            cookie.StartsWith("cav_refresh=", StringComparison.Ordinal) ||
            cookie.StartsWith("cav_google_external=", StringComparison.Ordinal));
    }

    private static Task<HttpResponseMessage> ExportAsync(
        HttpClient client,
        string report,
        string to = "2001-01-02",
        string driverName = DriverFilter,
        string? password = null) =>
        client.PostAsJsonAsync($"/reports/{report}/pdf", Filters(to, driverName, password), Ct);

    private static async Task AssertRefusedAsync(
        HttpClient client,
        string report,
        string code,
        string to = "2001-01-02",
        string driverName = DriverFilter,
        string? password = null)
    {
        using var response = await ExportAsync(client, report, to, driverName, password);
        Assert.Equal(HttpStatusCode.Forbidden, response.StatusCode);
        Assert.Equal(code, await ReadCodeAsync(response));
    }

    private static async Task<string?> ReadCodeAsync(HttpResponseMessage response) =>
        (await response.Content.ReadFromJsonAsync<JsonElement>(Ct)).GetProperty("code").GetString();

    private static async Task<JsonElement> ReadStateAsync(HttpClient client) =>
        await client.GetFromJsonAsync<JsonElement>("/reports/pdf-confirmation", Ct);

    private async Task RevokeAsync(int userId, string change)
    {
        await using var scope = factory.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<ControleAcessoVeiculosDbContext>();
        var doormanId = (await FindProfileAsync(db, ProfileNames.Doorman)).Id;
        FormattableString command = change switch
        {
            "profile" => $"UPDATE dbo.usuarios SET perfil_id = {doormanId} WHERE id = {userId}",
            "deactivated" => $"UPDATE dbo.usuarios SET ativo = false WHERE id = {userId}",
            "credential" => $"UPDATE dbo.usuarios SET versao_credencial = versao_credencial + 1 WHERE id = {userId}",
            _ => $"DELETE FROM dbo.sessoes_autenticacao WHERE usuario_id = {userId}"
        };
        Assert.Equal(1, await db.Database.ExecuteSqlAsync(command, Ct));
    }

    private Task<Account> CreateGoogleAccountAsync(string profile = ProfileNames.TransportationDepartment) =>
        CreateAccountAsync(profile, usesGoogle: true);

    private Task<Account> CreatePasswordAccountAsync(string profile) => CreateAccountAsync(profile, usesGoogle: false);

    private async Task<Account> CreateAccountAsync(string profileName, bool usesGoogle)
    {
        await using var scope = factory.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<ControleAcessoVeiculosDbContext>();
        var profile = await FindProfileAsync(db, profileName);
        var suffix = Guid.NewGuid().ToString("N");
        var person = new Pessoa($"Pessoa Exportação {suffix}");
        db.Pessoas.Add(person);
        await db.SaveChangesAsync(Ct);
        var user = usesGoogle
            ? new Usuario($"export-{suffix}@example.test", null, person.Id, profile.Id,
                metodoAutenticacao: MetodoAutenticacao.Google)
            : new Usuario($"export-{suffix}@example.test",
                scope.ServiceProvider.GetRequiredService<IPasswordHashService>().Hash(Password), person.Id, profile.Id);
        if (usesGoogle)
        {
            user.VincularIdentidadeGoogle($"fictional-subject-{suffix}", DateTime.UtcNow);
        }

        db.Usuarios.Add(user);
        await db.SaveChangesAsync(Ct);
        return await AddSessionAsync(new Account(
            user.Id, user.Email, user.GoogleSubject ?? "", profileName, "", new(user.Id, user.VersaoCredencial, Guid.Empty)));
    }

    private async Task<Account> AddSessionAsync(Account account)
    {
        await using var scope = factory.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<ControleAcessoVeiculosDbContext>();
        var now = DateTime.UtcNow;
        var session = account.Session with { SessionFamilyId = Guid.NewGuid() };
        db.SessoesAutenticacao.Add(new SessaoAutenticacao(
            account.Id, session.SessionFamilyId, RandomNumberGenerator.GetHexString(64, true), now, now.AddHours(1)));
        await db.SaveChangesAsync(Ct);
        var token = scope.ServiceProvider.GetRequiredService<IAccessTokenService>().Issue(
            account.Id, account.Email, account.Profile, session.CredentialVersion, false, session.SessionFamilyId);
        return account with { Session = session, Token = token.Value };
    }

    private static async Task<Perfil> FindProfileAsync(ControleAcessoVeiculosDbContext db, string name)
    {
        var profile = await db.Perfis.SingleOrDefaultAsync(item => item.Nome == name, Ct);
        if (profile is null)
        {
            profile = new Perfil(name, "Perfil criado exclusivamente para teste de integração.");
            db.Perfis.Add(profile);
            await db.SaveChangesAsync(Ct);
        }

        return profile;
    }

    private sealed record Account(
        int Id, string Email, string Subject, string Profile, string Token, ReportExportSession Session);

    private sealed class OffsetClock : TimeProvider
    {
        public TimeSpan Offset { get; set; }

        public override DateTimeOffset GetUtcNow() => base.GetUtcNow() + Offset;
    }

    private sealed class FailingRenderer : IAdministrativeReportPdfRenderer
    {
        public byte[] RenderVehicleMovements(AdministrativeReportExport<VehicleMovementExportItem> report) =>
            throw new AdministrativeReportRenderingException();

        public byte[] RenderInstitutionalFleet(AdministrativeReportExport<InstitutionalFleetReportItem> report) =>
            throw new AdministrativeReportRenderingException();
    }

    private sealed class StubReportStore(IAdministrativeReportStore inner) : IAdministrativeReportStore
    {
        public int? TotalCount { get; init; }
        public Exception? ConfirmationFailure { get; init; }

        public async Task<PagedAdministrativeReport<VehicleMovementReportItem>> SearchVehicleMovementsAsync(
            AdministrativeReportCriteria criteria, string timeZoneId, CancellationToken cancellationToken) =>
            WithTotal(await inner.SearchVehicleMovementsAsync(criteria, timeZoneId, cancellationToken));

        public Task<PagedAdministrativeReport<VehicleMovementExportItem>> LoadVehicleMovementExportAsync(
            AdministrativeReportCriteria criteria, string timeZoneId, CancellationToken cancellationToken) =>
            inner.LoadVehicleMovementExportAsync(criteria, timeZoneId, cancellationToken);

        public async Task<PagedAdministrativeReport<InstitutionalFleetReportItem>> SearchInstitutionalFleetAsync(
            AdministrativeReportCriteria criteria, string timeZoneId, CancellationToken cancellationToken) =>
            WithTotal(await inner.SearchInstitutionalFleetAsync(criteria, timeZoneId, cancellationToken));

        public Task RecordConsultationAsync(
            int actorUserId, string reportType, DateOnly from, DateOnly to, bool succeeded,
            CancellationToken cancellationToken) =>
            inner.RecordConsultationAsync(actorUserId, reportType, from, to, succeeded, cancellationToken);

        public Task<bool> TryRecordExportConfirmationAsync(
            int actorUserId, string reportType, ReportExportConfirmationState outcome,
            CancellationToken cancellationToken) =>
            ConfirmationFailure is null
                ? inner.TryRecordExportConfirmationAsync(actorUserId, reportType, outcome, cancellationToken)
                : Task.FromException<bool>(ConfirmationFailure);

        public Task<bool> TryRecordExportAsync(
            int actorUserId, string reportType, DateOnly from, DateOnly to, bool succeeded,
            CancellationToken cancellationToken) =>
            inner.TryRecordExportAsync(actorUserId, reportType, from, to, succeeded, cancellationToken);

        private PagedAdministrativeReport<TItem> WithTotal<TItem>(PagedAdministrativeReport<TItem> page) =>
            TotalCount is { } total ? page with { TotalCount = total } : page;
    }
}
