using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using ControleAcessoVeiculos.Application.Accounts;
using ControleAcessoVeiculos.Application.Authentication;
using ControleAcessoVeiculos.Application.Authorization;
using ControleAcessoVeiculos.Domain.Entities;
using ControleAcessoVeiculos.Infrastructure.Data;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;

namespace ControleAcessoVeiculos.IntegrationTests;

/// <summary>What a person who only knows the e-mail of an account can and cannot do to it.</summary>
[Collection(IntegrationTestCollection.Name)]
public sealed class LoginLockoutTests(ApiFactory factory)
{
    private const string WrongPassword = "Wrong-Fictitious-Test-123!";
    private const string NewPassword = "New-Fictitious-Test-456!";
    // The number of the written policy, so that changing the code alone fails here.
    private const int FailuresThatLock = 5;
    private const string LockAudit = "Account temporarily locked after failed authentication attempts.";

    private static CancellationToken Ct => TestContext.Current.CancellationToken;

    [Fact]
    public async Task LockCausedByAnotherPersonKeepsTheOpenSessionAndEndsAlone()
    {
        using var administrator = await TestSession.SignInAsync(factory, ProfileNames.Administrator);
        using var outsider = factory.CreateClient();
        await FailFiveTimesAsync(outsider, administrator.Email);
        var deadline = (await ReadUserAsync(administrator.UserId)).BloqueadoAte;
        Assert.InRange(deadline!.Value - DateTime.UtcNow, TimeSpan.FromMinutes(14), TimeSpan.FromMinutes(15));

        // Neither the right nor the wrong password moves the deadline.
        Assert.Equal(HttpStatusCode.Unauthorized, await LoginAsync(outsider, administrator.Email, WrongPassword));
        Assert.Equal(HttpStatusCode.Unauthorized, await LoginAsync(outsider, administrator.Email, TestSession.Password));
        Assert.Equal(deadline, (await ReadUserAsync(administrator.UserId)).BloqueadoAte);
        Assert.Equal(1, await CountLocksAsync(administrator.UserId));

        // Who was already working goes on, and the session can still be renewed.
        Assert.Equal(HttpStatusCode.OK, (await administrator.Client.GetAsync("/users", Ct)).StatusCode);
        Assert.Equal(HttpStatusCode.OK, await RefreshAsync(administrator.Client));

        // After the deadline the count starts again, so one mistake does not lock.
        await ExpireLockAsync(administrator.UserId);
        Assert.Equal(HttpStatusCode.Unauthorized, await LoginAsync(outsider, administrator.Email, WrongPassword));
        var released = await ReadUserAsync(administrator.UserId);
        Assert.Equal(1, released.TentativasFalhas);
        Assert.Null(released.BloqueadoAte);
        Assert.Equal(HttpStatusCode.OK, await LoginAsync(outsider, administrator.Email, TestSession.Password));

        // Residual risk, written in docs/security/local-auth-throttling.md: the lock can be repeated.
        await FailFiveTimesAsync(outsider, administrator.Email);
        Assert.Equal(2, await CountLocksAsync(administrator.UserId));
    }

    [Fact]
    public async Task AnotherAdministratorReleasesTheLockedAccount()
    {
        using var locked = await TestSession.SignInAsync(factory, ProfileNames.Administrator);
        using var colleague = await TestSession.SignInAsync(factory, ProfileNames.Administrator);
        using var outsider = factory.CreateClient();
        await FailFiveTimesAsync(outsider, locked.Email);

        using var reset = await colleague.Client.PostAsJsonAsync(
            $"/users/{locked.UserId}/temporary-credential", new { reason = CredentialResetReasons.Forgotten }, Ct);
        Assert.Equal(HttpStatusCode.OK, reset.StatusCode);
        using var body = JsonDocument.Parse(await reset.Content.ReadAsStringAsync(Ct));

        Assert.Equal(HttpStatusCode.Unauthorized, (await locked.Client.GetAsync("/users", Ct)).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, await LoginAsync(outsider, locked.Email, TestSession.Password));
        Assert.Equal(HttpStatusCode.OK, await LoginAsync(
            outsider, locked.Email, body.RootElement.GetProperty("temporaryCredential").GetString()!));
    }

    [Fact]
    public async Task OnlyAdministratorWithAnOpenSessionReleasesTheOwnAccountByChangingThePassword()
    {
        using var administrator = await TestSession.SignInAsync(factory, ProfileNames.Administrator);
        using var outsider = factory.CreateClient();
        await FailFiveTimesAsync(outsider, administrator.Email);

        using var refused = await administrator.Client.PostAsJsonAsync("/auth/password",
            new { currentPassword = WrongPassword, newPassword = NewPassword }, Ct);
        Assert.Equal(HttpStatusCode.BadRequest, refused.StatusCode);
        Assert.NotNull((await ReadUserAsync(administrator.UserId)).BloqueadoAte);

        using var changed = await administrator.Client.PostAsJsonAsync("/auth/password",
            new { currentPassword = TestSession.Password, newPassword = NewPassword }, Ct);
        Assert.Equal(HttpStatusCode.NoContent, changed.StatusCode);
        Assert.Equal(HttpStatusCode.OK, await LoginAsync(outsider, administrator.Email, NewPassword));
    }

    [Fact]
    public async Task SimultaneousFailuresCountFiveAndLockOnce()
    {
        using var account = await TestSession.SignInAsync(factory, ProfileNames.Administrator);
        using var outsider = factory.CreateClient();

        var statuses = await Task.WhenAll(Enumerable.Range(0, 12)
            .Select(_ => LoginAsync(outsider, account.Email, WrongPassword)));

        Assert.All(statuses, status => Assert.Equal(HttpStatusCode.Unauthorized, status));
        Assert.Equal(FailuresThatLock, (await ReadUserAsync(account.UserId)).TentativasFalhas);
        Assert.Equal(1, await CountLocksAsync(account.UserId));
        Assert.Equal(HttpStatusCode.Unauthorized, await LoginAsync(outsider, account.Email, TestSession.Password));
    }

    [Fact]
    public async Task RefusalDoesNotTellIfTheAccountExistsOrWhyItWasRefused()
    {
        using var active = await TestSession.SignInAsync(factory, ProfileNames.Administrator);
        using var locked = await TestSession.SignInAsync(factory, ProfileNames.Administrator);
        using var inactive = await TestSession.SignInAsync(factory, ProfileNames.Doorman);
        using var google = await TestSession.SignInAsync(factory, ProfileNames.Doorman);
        using var outsider = factory.CreateClient();
        await FailFiveTimesAsync(outsider, locked.Email);
        await LinkGoogleAsync(google.UserId);
        await UpdateAsync($"UPDATE dbo.usuarios SET ativo = false WHERE id = {inactive.UserId}");

        var unknown = await DescribeRefusalAsync(outsider, $"{Guid.NewGuid():N}@example.test", TestSession.Password);
        Assert.Equal(unknown, await DescribeRefusalAsync(outsider, active.Email, WrongPassword));
        Assert.Equal(unknown, await DescribeRefusalAsync(outsider, locked.Email, TestSession.Password));
        Assert.Equal(unknown, await DescribeRefusalAsync(outsider, inactive.Email, TestSession.Password));
        Assert.Equal(unknown, await DescribeRefusalAsync(outsider, google.Email, TestSession.Password));
    }

    [Fact]
    public async Task GoogleAccountCannotBeLockedByWrongPasswords()
    {
        using var doorman = await TestSession.SignInAsync(factory, ProfileNames.Doorman);
        using var outsider = factory.CreateClient();
        await LinkGoogleAsync(doorman.UserId);
        await FailFiveTimesAsync(outsider, doorman.Email);

        var untouched = await ReadUserAsync(doorman.UserId);
        Assert.Equal(0, untouched.TentativasFalhas);
        Assert.Null(untouched.BloqueadoAte);
        Assert.True(untouched.PodeAutenticarComGoogle(DateTime.UtcNow));
    }

    private static async Task<string> DescribeRefusalAsync(HttpClient client, string email, string password)
    {
        using var response = await client.PostAsJsonAsync("/auth/login", new { email, password }, Ct);
        Assert.Equal(HttpStatusCode.Unauthorized, response.StatusCode);
        // The correlation id is the only value that changes from one answer to the next.
        var headers = response.Headers.Concat(response.Content.Headers)
            .Select(header => header.Key.Contains("Correlation", StringComparison.OrdinalIgnoreCase)
                ? header.Key
                : $"{header.Key}: {string.Join(',', header.Value)}")
            .Order(StringComparer.Ordinal);
        return string.Join('\n', [.. headers, await response.Content.ReadAsStringAsync(Ct)]);
    }

    private static async Task FailFiveTimesAsync(HttpClient client, string email)
    {
        for (var attempt = 0; attempt < FailuresThatLock; attempt++)
        {
            Assert.Equal(HttpStatusCode.Unauthorized, await LoginAsync(client, email, WrongPassword));
        }
    }

    private static async Task<HttpStatusCode> LoginAsync(HttpClient client, string email, string password)
    {
        using var response = await client.PostAsJsonAsync("/auth/login", new { email, password }, Ct);
        return response.StatusCode;
    }

    private static async Task<HttpStatusCode> RefreshAsync(HttpClient client)
    {
        using var csrf = JsonDocument.Parse(await client.GetStringAsync("/auth/csrf", Ct));
        using var request = new HttpRequestMessage(HttpMethod.Post, "/auth/refresh");
        request.Headers.Add("X-CSRF-TOKEN", csrf.RootElement.GetProperty("requestToken").GetString());
        using var response = await client.SendAsync(request, Ct);
        return response.StatusCode;
    }

    private async Task LinkGoogleAsync(int userId)
    {
        using var scope = factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<ControleAcessoVeiculosDbContext>();
        var user = await db.Usuarios.SingleAsync(item => item.Id == userId, Ct);
        user.VincularIdentidadeGoogle($"fictitious-{Guid.NewGuid():N}", DateTime.UtcNow);
        await db.SaveChangesAsync(Ct);
    }

    private Task ExpireLockAsync(int userId) =>
        UpdateAsync($"UPDATE dbo.usuarios SET bloqueado_ate = now() - interval '1 second' WHERE id = {userId}");

    private async Task UpdateAsync(FormattableString sql)
    {
        using var scope = factory.Services.CreateScope();
        Assert.Equal(1, await scope.ServiceProvider.GetRequiredService<ControleAcessoVeiculosDbContext>()
            .Database.ExecuteSqlAsync(sql, Ct));
    }

    private async Task<int> CountLocksAsync(int userId)
    {
        using var scope = factory.Services.CreateScope();
        return await scope.ServiceProvider.GetRequiredService<ControleAcessoVeiculosDbContext>()
            .Auditorias.CountAsync(audit => audit.UsuarioId == userId && audit.Detalhes == LockAudit, Ct);
    }

    private async Task<Usuario> ReadUserAsync(int userId)
    {
        using var scope = factory.Services.CreateScope();
        return await scope.ServiceProvider.GetRequiredService<ControleAcessoVeiculosDbContext>()
            .Usuarios.AsNoTracking().SingleAsync(user => user.Id == userId, Ct);
    }
}
