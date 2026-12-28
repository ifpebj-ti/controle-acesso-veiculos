using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json;
using ControleAcessoVeiculos.API.Middleware;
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
public sealed class RateLimitingTests(ApiFactory factory)
{
    [Fact]
    public async Task LoginLimitShouldReturnCorrelatedProblemDetails()
    {
        using var limitedFactory = CreateLimitedFactory(
            globalPermitLimit: 100,
            loginPermitLimit: 2);
        using var client = limitedFactory.CreateClient();

        for (var attempt = 0; attempt < 2; attempt++)
        {
            var response = await SendInvalidLoginAsync(client);
            Assert.Equal(HttpStatusCode.Unauthorized, response.StatusCode);
        }

        var rejected = await SendInvalidLoginAsync(client);
        var body = JsonDocument.Parse(await rejected.Content.ReadAsStringAsync(TestContext.Current.CancellationToken));

        Assert.Equal(HttpStatusCode.TooManyRequests, rejected.StatusCode);
        Assert.StartsWith(
            "application/problem+json",
            rejected.Content.Headers.ContentType?.ToString());
        Assert.NotNull(rejected.Headers.RetryAfter?.Delta);
        Assert.Equal(429, body.RootElement.GetProperty("status").GetInt32());
        Assert.Equal(
            GetCorrelationId(rejected),
            body.RootElement.GetProperty("correlationId").GetString());
        Assert.Equal(
            body.RootElement.GetProperty("correlationId").GetString(),
            body.RootElement.GetProperty("traceId").GetString());
        Assert.DoesNotContain(
            "missing-rate-limit-user",
            await rejected.Content.ReadAsStringAsync(TestContext.Current.CancellationToken),
            StringComparison.OrdinalIgnoreCase);
    }

    [Fact]
    public async Task OneAddressAtItsLimitDoesNotStopAnotherFromSigningIn()
    {
        using var limitedFactory = CreateLimitedFactory(globalPermitLimit: 100, loginPermitLimit: 2)
            // The published Compose file turns this on, and the proxy sends the client address.
            .WithWebHostBuilder(builder => builder.UseSetting("ForwardedHeaders_Enabled", "true"));
        using var account = await TestSession.SignInAsync(limitedFactory, ProfileNames.Administrator);
        using var attacker = CreateClientAt(limitedFactory, "203.0.113.66");
        using var gatehouse = CreateClientAt(limitedFactory, "203.0.113.7");

        for (var attempt = 0; attempt < 2; attempt++)
        {
            Assert.Equal(HttpStatusCode.Unauthorized, (await SendInvalidLoginAsync(attacker)).StatusCode);
        }

        await AssertRejectedAsync(await SendInvalidLoginAsync(attacker));
        // At the limit, the answer is the same for an account that exists.
        await AssertRejectedAsync(await SignInAsync(attacker, account.Email));
        // An address invented by the client stays before the one that the proxy saw.
        using var disguised = CreateClientAt(limitedFactory, "198.51.100.9, 203.0.113.66");
        await AssertRejectedAsync(await SendInvalidLoginAsync(disguised));

        Assert.Equal(HttpStatusCode.OK, (await SignInAsync(gatehouse, account.Email)).StatusCode);
    }

    [Fact]
    public async Task SimultaneousLoginsDoNotPassTheLimit()
    {
        using var limitedFactory = CreateLimitedFactory(globalPermitLimit: 100, loginPermitLimit: 3);
        using var client = limitedFactory.CreateClient();

        var responses = await Task.WhenAll(Enumerable.Range(0, 12).Select(_ => SendInvalidLoginAsync(client)));

        Assert.Equal(3, responses.Count(response => response.StatusCode == HttpStatusCode.Unauthorized));
        foreach (var rejected in responses.Where(response => response.StatusCode != HttpStatusCode.Unauthorized))
        {
            await AssertRejectedAsync(rejected);
        }
    }

    private static HttpClient CreateClientAt(WebApplicationFactory<Program> application, string forwardedFor)
    {
        var client = application.CreateClient();
        client.DefaultRequestHeaders.Add("X-Forwarded-For", forwardedFor);
        return client;
    }

    private static Task<HttpResponseMessage> SignInAsync(HttpClient client, string email) =>
        client.PostAsJsonAsync("/auth/login", new { email, password = TestSession.Password },
            TestContext.Current.CancellationToken);

    [Fact]
    public async Task AnonymousRefreshDoesNotSpendTheQuotaOfLoginOrOfWhoHasASession()
    {
        using var limitedFactory = CreateLimitedFactory(
            globalPermitLimit: 4,
            loginPermitLimit: 2,
            sessionRefreshPermitLimit: 3,
            anonymousRefreshPermitLimit: 2);
        using var client = limitedFactory.CreateClient();

        for (var attempt = 0; attempt < 2; attempt++)
        {
            Assert.Equal(HttpStatusCode.BadRequest, (await RefreshAsync(client)).StatusCode);
        }

        // An empty cookie is no session either. The refusals also stay out of the global quota.
        for (var attempt = 0; attempt < 6; attempt++)
        {
            await AssertRejectedAsync(await RefreshAsync(client, attempt % 2 == 0 ? null : string.Empty));
        }

        for (var attempt = 0; attempt < 3; attempt++)
        {
            Assert.Equal(HttpStatusCode.BadRequest, (await RefreshAsync(client, "fictitious-session")).StatusCode);
        }

        for (var attempt = 0; attempt < 2; attempt++)
        {
            Assert.Equal(HttpStatusCode.Unauthorized, (await SendInvalidLoginAsync(client)).StatusCode);
        }

        Assert.Equal(HttpStatusCode.TooManyRequests, (await SendInvalidLoginAsync(client)).StatusCode);
    }

    [Fact]
    public async Task ChangingTheSessionCookieDoesNotOpenAnotherQuota()
    {
        using var limitedFactory = CreateLimitedFactory(
            globalPermitLimit: 100,
            loginPermitLimit: 1,
            sessionRefreshPermitLimit: 3,
            anonymousRefreshPermitLimit: 1);
        using var client = limitedFactory.CreateClient();

        for (var attempt = 0; attempt < 3; attempt++)
        {
            Assert.Equal(HttpStatusCode.BadRequest,
                (await RefreshAsync(client, $"fictitious-session-{attempt}")).StatusCode);
        }

        await AssertRejectedAsync(await RefreshAsync(client, "fictitious-session-3"));
        Assert.Equal(HttpStatusCode.Unauthorized, (await SendInvalidLoginAsync(client)).StatusCode);
        Assert.Equal(HttpStatusCode.TooManyRequests, (await SendInvalidLoginAsync(client)).StatusCode);
    }

    private static async Task<HttpResponseMessage> RefreshAsync(HttpClient client, string? session = null)
    {
        using var request = new HttpRequestMessage(HttpMethod.Post, "/auth/refresh");
        if (session is not null)
        {
            request.Headers.Add("Cookie", $"cav_refresh={session}");
        }

        return await client.SendAsync(request, TestContext.Current.CancellationToken);
    }

    private static async Task AssertRejectedAsync(HttpResponseMessage response)
    {
        Assert.Equal(HttpStatusCode.TooManyRequests, response.StatusCode);
        Assert.InRange(response.Headers.RetryAfter!.Delta!.Value.TotalSeconds, 1, 60);
        using var body = JsonDocument.Parse(
            await response.Content.ReadAsStringAsync(TestContext.Current.CancellationToken));
        Assert.Equal(GetCorrelationId(response), body.RootElement.GetProperty("correlationId").GetString());
    }

    [Fact]
    public async Task HealthChecksShouldRemainAvailableAfterGlobalLimit()
    {
        using var limitedFactory = CreateLimitedFactory(
            globalPermitLimit: 1,
            loginPermitLimit: 100);
        using var client = limitedFactory.CreateClient();

        var first = await client.GetAsync("/access-records/open", TestContext.Current.CancellationToken);
        var rejected = await client.GetAsync("/access-records/open", TestContext.Current.CancellationToken);
        var health = await client.GetAsync("/health/live", TestContext.Current.CancellationToken);

        Assert.Equal(HttpStatusCode.Unauthorized, first.StatusCode);
        Assert.Equal(HttpStatusCode.TooManyRequests, rejected.StatusCode);
        health.EnsureSuccessStatusCode();
    }

    [Fact]
    public async Task AuthenticatedUsersShouldHaveIndependentGlobalPartitions()
    {
        using var limitedFactory = CreateLimitedFactory(
            globalPermitLimit: 1,
            loginPermitLimit: 100);
        var firstToken = await CreateUserAndIssueTokenAsync(limitedFactory);
        var secondToken = await CreateUserAndIssueTokenAsync(limitedFactory);
        using var firstClient = CreateAuthenticatedClient(limitedFactory, firstToken);
        using var secondClient = CreateAuthenticatedClient(limitedFactory, secondToken);

        var firstResponse = await firstClient.GetAsync("/access-records/open", TestContext.Current.CancellationToken);
        var firstRejected = await firstClient.GetAsync("/access-records/open", TestContext.Current.CancellationToken);
        var secondResponse = await secondClient.GetAsync("/access-records/open", TestContext.Current.CancellationToken);

        firstResponse.EnsureSuccessStatusCode();
        Assert.Equal(HttpStatusCode.TooManyRequests, firstRejected.StatusCode);
        secondResponse.EnsureSuccessStatusCode();
    }

    [Fact]
    public async Task PasswordChangeUsesDedicatedAuthenticatedLimit()
    {
        using var limitedFactory = CreateLimitedFactory(
            globalPermitLimit: 100,
            loginPermitLimit: 100,
            passwordChangePermitLimit: 2);
        var token = await CreateUserAndIssueTokenAsync(limitedFactory);
        using var client = CreateAuthenticatedClient(limitedFactory, token);

        for (var attempt = 0; attempt < 2; attempt++)
        {
            var response = await SendInvalidPasswordChangeAsync(client);
            Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        }

        var rejected = await SendInvalidPasswordChangeAsync(client);

        Assert.Equal(HttpStatusCode.TooManyRequests, rejected.StatusCode);
        Assert.NotNull(rejected.Headers.RetryAfter?.Delta);
    }

    [Fact]
    public async Task AdministrativeReportExportUsesDedicatedAuthenticatedLimit()
    {
        using var limitedFactory = CreateLimitedFactory(
            globalPermitLimit: 100,
            loginPermitLimit: 100,
            passwordChangePermitLimit: 2);
        var token = await CreateUserAndIssueTokenAsync(limitedFactory);
        using var client = CreateAuthenticatedClient(limitedFactory, token);

        for (var attempt = 0; attempt < 2; attempt++)
        {
            var response = await SendInvalidReportExportAsync(client);
            Assert.Equal(HttpStatusCode.Forbidden, response.StatusCode);
        }

        var rejected = await SendInvalidReportExportAsync(client);

        Assert.Equal(HttpStatusCode.TooManyRequests, rejected.StatusCode);
        Assert.NotNull(rejected.Headers.RetryAfter?.Delta);
    }

    [Fact]
    public void InvalidLimitsShouldFailDuringStartup()
    {
        using var invalidFactory = factory.WithWebHostBuilder(builder =>
            builder.UseSetting("RateLimiting:GlobalPermitLimit", "0"));

        var exception = Assert.Throws<InvalidOperationException>(
            invalidFactory.CreateClient);

        Assert.Contains(
            "RateLimiting:GlobalPermitLimit",
            exception.Message,
            StringComparison.Ordinal);
    }

    private WebApplicationFactory<Program> CreateLimitedFactory(
        int globalPermitLimit,
        int loginPermitLimit,
        int passwordChangePermitLimit = 100,
        int sessionRefreshPermitLimit = 100,
        int anonymousRefreshPermitLimit = 100) =>
        factory.WithWebHostBuilder(builder =>
        {
            builder.UseSetting(
                "RateLimiting:GlobalPermitLimit",
                globalPermitLimit.ToString());
            builder.UseSetting("RateLimiting:GlobalWindowSeconds", "60");
            builder.UseSetting(
                "RateLimiting:LoginPermitLimit",
                loginPermitLimit.ToString());
            builder.UseSetting("RateLimiting:LoginWindowSeconds", "60");
            builder.UseSetting(
                "RateLimiting:PasswordChangePermitLimit",
                passwordChangePermitLimit.ToString());
            builder.UseSetting("RateLimiting:PasswordChangeWindowSeconds", "60");
            builder.UseSetting(
                "RateLimiting:SessionRefreshPermitLimit",
                sessionRefreshPermitLimit.ToString());
            builder.UseSetting(
                "RateLimiting:AnonymousRefreshPermitLimit",
                anonymousRefreshPermitLimit.ToString());
        });

    private static async Task<HttpResponseMessage> SendInvalidLoginAsync(
        HttpClient client) =>
        await client.PostAsJsonAsync("/auth/login", new
        {
            email = "missing-rate-limit-user@example.test",
            password = "Invalid-test-password-123!"
        });

    private static async Task<HttpResponseMessage> SendInvalidPasswordChangeAsync(
        HttpClient client) =>
        await client.PostAsJsonAsync("/auth/password", new
        {
            currentPassword = "Wrong-test-password-123!",
            newPassword = "New-test-password-456!"
        });

    private static async Task<HttpResponseMessage> SendInvalidReportExportAsync(
        HttpClient client) =>
        await client.PostAsJsonAsync("/reports/vehicle-movements/pdf", new
        {
            from = "2001-01-01",
            to = "2001-01-02",
            currentPassword = "Wrong-test-password-123!"
        });

    private static async Task<string> CreateUserAndIssueTokenAsync(
        WebApplicationFactory<Program> limitedFactory)
    {
        using var scope = limitedFactory.Services.CreateScope();
        var dbContext = scope.ServiceProvider
            .GetRequiredService<ControleAcessoVeiculosDbContext>();
        var passwordHashService = scope.ServiceProvider
            .GetRequiredService<IPasswordHashService>();
        var tokenService = scope.ServiceProvider.GetRequiredService<IAccessTokenService>();
        var profile = await dbContext.Perfis.SingleOrDefaultAsync(item =>
            item.Nome == ProfileNames.Administrator);

        if (profile is null)
        {
            profile = new Perfil(
                ProfileNames.Administrator,
                "Perfil criado exclusivamente para teste de integração.");
            dbContext.Perfis.Add(profile);
        }

        var suffix = Guid.NewGuid().ToString("N");
        var person = new Pessoa($"Pessoa Rate Limit {suffix}");
        dbContext.Pessoas.Add(person);
        await dbContext.SaveChangesAsync();

        var email = $"rate-limit-{suffix}@example.test";
        var user = new Usuario(
            email,
            passwordHashService.Hash("Test-only-password-123!"),
            person.Id,
            profile.Id);
        dbContext.Usuarios.Add(user);
        await dbContext.SaveChangesAsync();

        var now = DateTime.UtcNow;
        var familyId = Guid.NewGuid();
        dbContext.SessoesAutenticacao.Add(new SessaoAutenticacao(
            user.Id, familyId, Convert.ToHexString(System.Security.Cryptography.RandomNumberGenerator.GetBytes(32)).ToLowerInvariant(), now, now.AddHours(1)));
        await dbContext.SaveChangesAsync();

        return tokenService.Issue(
            user.Id,
            email,
            ProfileNames.Administrator,
            user.VersaoCredencial,
            requiresPasswordChange: false,
            sessionFamilyId: familyId).Value;
    }

    private static HttpClient CreateAuthenticatedClient(
        WebApplicationFactory<Program> limitedFactory,
        string token)
    {
        var client = limitedFactory.CreateClient();
        client.DefaultRequestHeaders.Authorization =
            new AuthenticationHeaderValue("Bearer", token);
        return client;
    }

    private static string GetCorrelationId(HttpResponseMessage response) =>
        Assert.Single(response.Headers.GetValues(
            RequestSafetyMiddleware.CorrelationIdHeaderName));
}
