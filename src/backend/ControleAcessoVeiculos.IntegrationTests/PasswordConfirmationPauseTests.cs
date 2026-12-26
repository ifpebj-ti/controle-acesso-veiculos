using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using ControleAcessoVeiculos.Application.Accounts;
using ControleAcessoVeiculos.Application.AdministrativeReports;
using ControleAcessoVeiculos.Application.Authentication;
using ControleAcessoVeiculos.Application.Authorization;
using ControleAcessoVeiculos.Domain.Entities;
using ControleAcessoVeiculos.Infrastructure.Data;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;

namespace ControleAcessoVeiculos.IntegrationTests;

[Collection(IntegrationTestCollection.Name)]
public sealed class PasswordConfirmationPauseTests : IDisposable
{
    private const string Password = "Test-only-password-123!";
    private const string WrongPassword = "Wrong-test-password-123!";
    private const string NewPassword = "New-test-password-456!";
    private const string PauseAudit = "Password confirmation temporarily paused.";

    // Raises the in-memory limit so that only the persistent pause can answer 429.
    private readonly WebApplicationFactory<Program> factory;

    public PasswordConfirmationPauseTests(ApiFactory baseFactory) =>
        factory = baseFactory.WithWebHostBuilder(builder =>
            builder.UseSetting("RateLimiting:PasswordChangePermitLimit", "10000"));

    public void Dispose() => factory.Dispose();

    [Theory]
    [InlineData(ProfileNames.Administrator, "vehicle-movements")]
    [InlineData(ProfileNames.TransportationDepartment, "institutional-fleet")]
    public async Task ExportFailuresPauseExportAndPasswordChangeButNotLogin(string profile, string report)
    {
        var ct = TestContext.Current.CancellationToken;
        var (userId, email) = await CreateUserAsync(profile);
        using var client = await SignInAsync(email);

        for (var attempt = 1; attempt < 5; attempt++)
        {
            using var rejected = await ExportAsync(client, WrongPassword, report);
            Assert.Equal(HttpStatusCode.Forbidden, rejected.StatusCode);
        }

        using var pausing = await ExportAsync(client, WrongPassword, report);
        AssertPaused(pausing);
        var paused = await ReadUserAsync(userId);

        // Neither operation accepts even the right password, and refusals do not extend the pause.
        using var export = await ExportAsync(client, Password, report);
        AssertPaused(export);
        using var change = await ChangeAsync(client, Password);
        AssertPaused(change);
        using var guess = await ChangeAsync(client, WrongPassword);
        AssertPaused(guess);
        var unchanged = await ReadUserAsync(userId);
        Assert.Equal(5, unchanged.FalhasConfirmacaoSenha);
        Assert.Equal(paused.PausaConfirmacaoSenhaAte, unchanged.PausaConfirmacaoSenhaAte);
        Assert.Equal(0, unchanged.TentativasFalhas);
        Assert.Null(unchanged.BloqueadoAte);

        using var newSession = await SignInAsync(email);
        using var scope = factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<ControleAcessoVeiculosDbContext>();
        var audit = Assert.Single(await db.Auditorias.AsNoTracking()
            .Where(item => item.RegistroId == userId && item.Detalhes == PauseAudit)
            .ToListAsync(ct));
        Assert.DoesNotContain(WrongPassword, audit.DadosNovos, StringComparison.Ordinal);
        Assert.DoesNotContain(email, audit.DadosNovos, StringComparison.OrdinalIgnoreCase);

        await db.Database.ExecuteSqlAsync(
            $"UPDATE dbo.usuarios SET pausa_confirmacao_senha_ate = now() - interval '1 second' WHERE id = {userId}", ct);
        using var afterPause = await ExportAsync(client, Password, report);
        Assert.Equal(HttpStatusCode.OK, afterPause.StatusCode);
    }

    [Fact]
    public async Task ConcurrentFailuresInBothOperationsShareOneCounter()
    {
        var (userId, email) = await CreateUserAsync(ProfileNames.Administrator);
        using var client = await SignInAsync(email);

        var responses = await Task.WhenAll(
            ChangeAsync(client, WrongPassword),
            ExportAsync(client, WrongPassword),
            ChangeAsync(client, WrongPassword),
            ExportAsync(client, WrongPassword),
            ChangeAsync(client, WrongPassword));

        foreach (var response in responses)
        {
            using (response)
            {
                Assert.Contains(response.StatusCode, new[]
                {
                    HttpStatusCode.BadRequest, HttpStatusCode.Forbidden, HttpStatusCode.TooManyRequests
                });
            }
        }

        Assert.Single(responses, response => response.StatusCode == HttpStatusCode.TooManyRequests);
        Assert.Equal(5, (await ReadUserAsync(userId)).FalhasConfirmacaoSenha);
        using var export = await ExportAsync(client, Password);
        AssertPaused(export);
    }

    [Fact]
    public async Task AdministratorResetClearsThePause()
    {
        var ct = TestContext.Current.CancellationToken;
        var (userId, email) = await CreateUserAsync(ProfileNames.TransportationDepartment);
        var (_, administratorEmail) = await CreateUserAsync(ProfileNames.Administrator);
        using var client = await SignInAsync(email);
        for (var attempt = 0; attempt < 5; attempt++)
        {
            using var rejected = await ExportAsync(client, WrongPassword);
        }

        Assert.NotNull((await ReadUserAsync(userId)).PausaConfirmacaoSenhaAte);
        using var administrator = await SignInAsync(administratorEmail);
        using var reset = await administrator.PostAsJsonAsync(
            $"/users/{userId}/temporary-credential",
            new { reason = CredentialResetReasons.Forgotten },
            ct);

        Assert.True(reset.IsSuccessStatusCode);
        var user = await ReadUserAsync(userId);
        Assert.Equal(0, user.FalhasConfirmacaoSenha);
        Assert.Null(user.PrimeiraFalhaConfirmacaoSenhaEm);
        Assert.Null(user.PausaConfirmacaoSenhaAte);
    }

    [Fact]
    public async Task ExportWithStaleCredentialVersionDoesNotCountAgainstTheAccount()
    {
        var (userId, _) = await CreateUserAsync(ProfileNames.Administrator);
        var version = (await ReadUserAsync(userId)).VersaoCredencial;
        using var scope = factory.Services.CreateScope();
        var security = scope.ServiceProvider.GetRequiredService<IAdministrativeReportExportSecurity>();

        foreach (var password in new[] { Password, WrongPassword })
        {
            var confirmation = await security.ConfirmLocalPasswordAsync(
                userId, version + 1, password, TestContext.Current.CancellationToken);
            Assert.Equal(AdministrativeReportExportConfirmationStatus.Unauthorized, confirmation.Status);
        }

        Assert.Equal(0, (await ReadUserAsync(userId)).FalhasConfirmacaoSenha);
    }

    private static void AssertPaused(HttpResponseMessage response)
    {
        Assert.Equal(HttpStatusCode.TooManyRequests, response.StatusCode);
        Assert.InRange(response.Headers.RetryAfter!.Delta!.Value.TotalSeconds, 1, 300);
        Assert.True(response.Headers.CacheControl?.NoStore);
    }

    private static Task<HttpResponseMessage> ExportAsync(
        HttpClient client,
        string currentPassword,
        string report = "vehicle-movements") =>
        client.PostAsJsonAsync($"/reports/{report}/pdf", new
        {
            from = "2001-01-01",
            to = "2001-01-02",
            currentPassword
        }, TestContext.Current.CancellationToken);

    private static Task<HttpResponseMessage> ChangeAsync(HttpClient client, string currentPassword) =>
        client.PostAsJsonAsync("/auth/password", new { currentPassword, newPassword = NewPassword },
            TestContext.Current.CancellationToken);

    private async Task<HttpClient> SignInAsync(string email)
    {
        var client = factory.CreateClient();
        using var response = await client.PostAsJsonAsync(
            "/auth/login", new { email, password = Password }, TestContext.Current.CancellationToken);
        response.EnsureSuccessStatusCode();
        var login = await response.Content.ReadFromJsonAsync<LoginResponse>(
            TestContext.Current.CancellationToken);
        client.DefaultRequestHeaders.Authorization =
            new AuthenticationHeaderValue("Bearer", login!.AccessToken);
        return client;
    }

    private async Task<Usuario> ReadUserAsync(int userId)
    {
        using var scope = factory.Services.CreateScope();
        return await scope.ServiceProvider.GetRequiredService<ControleAcessoVeiculosDbContext>()
            .Usuarios.AsNoTracking()
            .SingleAsync(item => item.Id == userId, TestContext.Current.CancellationToken);
    }

    private async Task<(int UserId, string Email)> CreateUserAsync(string profileName)
    {
        var ct = TestContext.Current.CancellationToken;
        using var scope = factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<ControleAcessoVeiculosDbContext>();
        var hasher = scope.ServiceProvider.GetRequiredService<IPasswordHashService>();
        var profile = await db.Perfis.SingleOrDefaultAsync(item => item.Nome == profileName, ct);
        if (profile is null)
        {
            profile = new Perfil(profileName, "Perfil criado exclusivamente para teste de integração.");
            db.Perfis.Add(profile);
        }

        var suffix = Guid.NewGuid().ToString("N");
        var person = new Pessoa($"Pessoa Confirmação {suffix}");
        db.Pessoas.Add(person);
        await db.SaveChangesAsync(ct);
        var user = new Usuario(
            $"confirmation-{suffix}@example.test", hasher.Hash(Password), person.Id, profile.Id);
        db.Usuarios.Add(user);
        await db.SaveChangesAsync(ct);
        return (user.Id, user.Email);
    }

    private sealed record LoginResponse(string AccessToken);
}
