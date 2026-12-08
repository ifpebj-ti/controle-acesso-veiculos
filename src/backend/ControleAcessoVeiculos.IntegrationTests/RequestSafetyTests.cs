using System.Net;
using System.Net.Http.Headers;
using System.Text;
using System.Text.Json;
using ControleAcessoVeiculos.API.Middleware;
using ControleAcessoVeiculos.Application.Authentication;
using ControleAcessoVeiculos.Application.Authorization;
using ControleAcessoVeiculos.Domain.Entities;
using ControleAcessoVeiculos.Infrastructure.Data;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;

namespace ControleAcessoVeiculos.IntegrationTests;

[Collection(IntegrationTestCollection.Name)]
public sealed class RequestSafetyTests(ApiFactory factory)
{
    [Theory]
    [InlineData("/users", HttpStatusCode.OK)]
    [InlineData("/audits", HttpStatusCode.OK)]
    [InlineData("/access-records/open", HttpStatusCode.OK)]
    [InlineData("/reports/vehicle-movements?from=2001-01-01&to=2001-01-01", HttpStatusCode.OK)]
    [InlineData("/not-a-real-endpoint", HttpStatusCode.NotFound)]
    public async Task AuthenticatedResponsesPreventHttpStorage(string path, HttpStatusCode expectedStatus)
    {
        using var client = factory.CreateClient();
        client.DefaultRequestHeaders.Authorization =
            new AuthenticationHeaderValue("Bearer", await CreateAccessTokenAsync());
        using var response = await client.GetAsync(path, TestContext.Current.CancellationToken);
        Assert.Equal(expectedStatus, response.StatusCode);
        Assert.True(response.Headers.CacheControl?.NoStore);
    }

    [Fact]
    public async Task RejectedBearerResponsePreventsHttpStorage()
    {
        using var client = factory.CreateClient();
        client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", "invalid-test-token");
        using var response = await client.GetAsync("/users", TestContext.Current.CancellationToken);
        Assert.Equal(HttpStatusCode.Unauthorized, response.StatusCode);
        Assert.True(response.Headers.CacheControl?.NoStore);
    }

    [Fact]
    public async Task AnonymousHealthPreservesItsExistingNoStorePolicy()
    {
        using var client = factory.CreateClient();
        using var response = await client.GetAsync("/health", TestContext.Current.CancellationToken);
        response.EnsureSuccessStatusCode();
        Assert.True(response.Headers.CacheControl?.NoStore);
    }

    [Fact]
    public async Task ResponseShouldContainServerGeneratedCorrelationId()
    {
        using var client = factory.CreateClient();

        var response = await client.GetAsync("/health", TestContext.Current.CancellationToken);

        response.EnsureSuccessStatusCode();
        var value = Assert.Single(response.Headers.GetValues(
            RequestSafetyMiddleware.CorrelationIdHeaderName));
        Assert.True(Guid.TryParseExact(value, "D", out _));
    }

    [Fact]
    public async Task ClientCorrelationHeaderDoesNotControlRequestIdentity()
    {
        using var client = factory.CreateClient();
        var supplied = Guid.NewGuid().ToString("D");
        client.DefaultRequestHeaders.Add(RequestSafetyMiddleware.CorrelationIdHeaderName, supplied);

        using var first = await client.GetAsync("/health", TestContext.Current.CancellationToken);
        using var second = await client.GetAsync("/health", TestContext.Current.CancellationToken);

        first.EnsureSuccessStatusCode();
        second.EnsureSuccessStatusCode();
        var firstId = GetCorrelationId(first);
        var secondId = GetCorrelationId(second);
        Assert.True(Guid.TryParseExact(firstId, "D", out _));
        Assert.True(Guid.TryParseExact(secondId, "D", out _));
        Assert.NotEqual(supplied, firstId);
        Assert.NotEqual(supplied, secondId);
        Assert.NotEqual(firstId, secondId);
    }

    [Fact]
    public async Task InvalidCorrelationIdShouldBeReplaced()
    {
        using var client = factory.CreateClient();
        client.DefaultRequestHeaders.Add(
            RequestSafetyMiddleware.CorrelationIdHeaderName,
            "invalid-correlation-id");

        var response = await client.GetAsync("/health", TestContext.Current.CancellationToken);

        response.EnsureSuccessStatusCode();
        var value = Assert.Single(response.Headers.GetValues(
            RequestSafetyMiddleware.CorrelationIdHeaderName));
        Assert.NotEqual("invalid-correlation-id", value);
        Assert.True(Guid.TryParseExact(value, "D", out _));
    }

    [Fact]
    public async Task OversizedPayloadShouldReturnProblemDetails()
    {
        factory.RequestLogs.Clear();
        using var client = factory.CreateClient();
        using var content = new StringContent(
            new string('a', RequestSafetyMiddleware.MaximumRequestBodySize + 1),
            Encoding.UTF8,
            "application/json");

        var response = await client.PostAsync("/auth/login", content, TestContext.Current.CancellationToken);
        var body = await ReadProblemDetailsAsync(response);

        Assert.Equal(HttpStatusCode.RequestEntityTooLarge, response.StatusCode);
        Assert.Equal(413, body.RootElement.GetProperty("status").GetInt32());
        Assert.Equal(
            GetCorrelationId(response),
            body.RootElement.GetProperty("correlationId").GetString());
        Assert.Equal(
            body.RootElement.GetProperty("correlationId").GetString(),
            body.RootElement.GetProperty("traceId").GetString());
        Assert.Contains(
            factory.RequestLogs.Messages,
            message => message.Contains("413", StringComparison.Ordinal));
    }

    [Fact]
    public async Task RequestLogShouldExcludeQueryAndAuthorizationHeader()
    {
        factory.RequestLogs.Clear();
        using var client = factory.CreateClient();
        client.DefaultRequestHeaders.Authorization =
            new AuthenticationHeaderValue("Bearer", "secret-test-token");

        var response = await client.GetAsync("/health?document=secret-test-document", TestContext.Current.CancellationToken);

        response.EnsureSuccessStatusCode();
        Assert.Contains(
            factory.RequestLogs.Messages,
            message => message.Contains("GET /health", StringComparison.Ordinal));
        Assert.DoesNotContain(
            factory.RequestLogs.Messages,
            message => message.Contains("secret-test", StringComparison.Ordinal));
    }

    [Theory]
    [InlineData("GET", "GET")]
    [InlineData("POST", "POST")]
    [InlineData("CUSTOM", "<other-method>")]
    [InlineData("GET\r\nInjected: true", "<other-method>")]
    [InlineData("", "<other-method>")]
    [InlineData(null, "<other-method>")]
    public void RequestMethodForLogsShouldUseFixedSafeValues(
        string? method,
        string expected)
    {
        Assert.Equal(expected, RequestSafetyMiddleware.GetSafeRequestMethod(method));
    }

    [Fact]
    public async Task UnauthorizedResponseShouldUseCorrelatedProblemDetails()
    {
        using var client = factory.CreateClient();

        var response = await client.GetAsync("/access-records/open", TestContext.Current.CancellationToken);
        var body = await ReadProblemDetailsAsync(response);

        Assert.Equal(HttpStatusCode.Unauthorized, response.StatusCode);
        Assert.Equal(401, body.RootElement.GetProperty("status").GetInt32());
        Assert.Equal(
            GetCorrelationId(response),
            body.RootElement.GetProperty("correlationId").GetString());
    }

    [Fact]
    public async Task UnhandledExceptionShouldNotExposeInternalDetails()
    {
        factory.RequestLogs.Clear();
        using var client = factory.CreateClient();
        var accessToken = await CreateAccessTokenAsync();
        client.DefaultRequestHeaders.Authorization =
            new AuthenticationHeaderValue("Bearer", accessToken);

        var response = await client.GetAsync("/__tests/unhandled-error", TestContext.Current.CancellationToken);
        var responseText = await response.Content.ReadAsStringAsync(TestContext.Current.CancellationToken);
        using var body = JsonDocument.Parse(responseText);

        Assert.Equal(HttpStatusCode.InternalServerError, response.StatusCode);
        Assert.StartsWith("application/problem+json", response.Content.Headers.ContentType?.ToString());
        Assert.Equal(500, body.RootElement.GetProperty("status").GetInt32());
        Assert.Equal(
            GetCorrelationId(response),
            body.RootElement.GetProperty("correlationId").GetString());
        Assert.DoesNotContain("sensitive-database-password", responseText, StringComparison.OrdinalIgnoreCase);
        Assert.DoesNotContain("InvalidOperationException", responseText, StringComparison.OrdinalIgnoreCase);
        Assert.DoesNotContain("stack", responseText, StringComparison.OrdinalIgnoreCase);
        Assert.DoesNotContain(
            factory.RequestLogs.Messages,
            message => message.Contains(
                "sensitive-database-password",
                StringComparison.OrdinalIgnoreCase));
        Assert.Contains(
            factory.RequestLogs.Messages,
            message => message.Contains(
                typeof(InvalidOperationException).FullName!,
                StringComparison.Ordinal));
    }

    private static async Task<JsonDocument> ReadProblemDetailsAsync(
        HttpResponseMessage response)
    {
        Assert.StartsWith(
            "application/problem+json",
            response.Content.Headers.ContentType?.ToString());
        return JsonDocument.Parse(await response.Content.ReadAsStringAsync());
    }

    private async Task<string> CreateAccessTokenAsync()
    {
        using var scope = factory.Services.CreateScope();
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
        var person = new Pessoa($"Pessoa Request Safety {suffix}");
        dbContext.Pessoas.Add(person);
        await dbContext.SaveChangesAsync();

        var email = $"request-safety-{suffix}@example.test";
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

    private static string GetCorrelationId(HttpResponseMessage response) =>
        Assert.Single(response.Headers.GetValues(
            RequestSafetyMiddleware.CorrelationIdHeaderName));
}
