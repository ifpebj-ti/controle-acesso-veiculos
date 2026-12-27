using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json;
using ControleAcessoVeiculos.Application.Authentication;
using ControleAcessoVeiculos.Application.Authorization;
using ControleAcessoVeiculos.Domain.Entities;
using ControleAcessoVeiculos.Infrastructure.Data;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Routing;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;

namespace ControleAcessoVeiculos.IntegrationTests;

/// <summary>
/// Single reference for who reaches each endpoint. Every request uses an empty body or an
/// unknown id, so an allowed profile gets a validation error or 404 and nothing is changed.
/// </summary>
[Collection(IntegrationTestCollection.Name)]
public sealed class ProfilePermissionMatrixTests(ApiFactory factory)
{
    private const string Password = "Test-only-password-123!";
    private const string InvalidReport = """{"from":"2001-02-01","to":"2001-01-01","currentPassword":"not-checked"}""";

    private static readonly string[] Everyone =
    [
        ProfileNames.Doorman, ProfileNames.SecurityGuard,
        ProfileNames.TransportationDepartment, ProfileNames.Administrator
    ];
    private static readonly string[] Operation =
        [ProfileNames.Doorman, ProfileNames.SecurityGuard, ProfileNames.TransportationDepartment];
    private static readonly string[] Gatehouse = [ProfileNames.Doorman, ProfileNames.SecurityGuard];
    private static readonly string[] Transportation = [ProfileNames.TransportationDepartment];
    private static readonly string[] TransportationAndAdministrator =
        [ProfileNames.TransportationDepartment, ProfileNames.Administrator];
    private static readonly string[] Administrator = [ProfileNames.Administrator];

    // Changes to the operation. Administrador must not appear in any of these rows.
    private static readonly Permission[] OperationalWrites =
    [
        new("POST /access-records/entries", Gatehouse),
        new("POST /access-records/{accessRecordId:int}/exit", Operation),
        new("POST /access-records/{accessRecordId:int}/exit-deadline/extension", Gatehouse),
        new("POST /access-records/{accessRecordId:int}/exceptional-closure", Operation),
        new("PUT /access-records/{accessRecordId:int}/correction", Operation),
        new("POST /access-records/{accessRecordId:int}/correction-requests", Operation),
        new("POST /access-correction-requests/{id:int}/decision", Transportation),
        new("POST /access-correction-requests/{id:int}/cancellation", Operation),
        new("POST /institutional-vehicle-usages/departures", Operation),
        new("POST /institutional-vehicle-usages/{usageId:int}/returns", Operation),
        new("POST /institutional-vehicle-usages/{usageId:int}/mileage-correction-requests", Operation),
        new("POST /mileage-correction-requests/{id:int}/decision", Transportation),
        new("POST /mileage-correction-requests/{id:int}/cancellation", Operation),
        new("POST /event-authorizations", Transportation),
        new("PUT /event-authorizations/{id:int}", Transportation),
        new("DELETE /event-authorizations/{id:int}", Transportation),
        new("POST /institutional-vehicles", Transportation),
        new("PUT /institutional-vehicles/{id:int}", Transportation),
        new("DELETE /institutional-vehicles/{id:int}", Transportation),
        new("POST /institutional-vehicles/{id:int}/reactivation", Transportation),
        new("PUT /vehicles/{vehicleId:int:min(1)}/type", Transportation),
        new("POST /institutional-drivers", Transportation),
        new("DELETE /institutional-drivers/{id:int}", Transportation),
        new("POST /institutional-drivers/{id:int}/reactivation", Transportation),
        new("POST /campus-drivers", Transportation),
        new("POST /campus-drivers/{personId:int:min(1)}/vehicles", Transportation),
        new("POST /campus-drivers/{personId:int:min(1)}/deactivate", Transportation),
        new("POST /paper-reconciliation/incidents", Transportation),
        new("POST /paper-reconciliation/imports", Operation),
        new("POST /paper-reconciliation/imports/{accessRecordId:int:min(1)}/review", Transportation)
    ];

    private static readonly Permission[] OtherPermissions =
    [
        new("GET /access-records/open", Everyone),
        new("GET /access-records/history", Everyone),
        // This one only fills in a new entry, so Administrador does not receive the personal data.
        new("GET /access-records/entry-suggestions", Operation, "?query=zzz"),
        new("GET /access-correction-requests", Everyone),
        new("GET /access-correction-requests/{id:int}", Everyone),
        new("GET /access-correction-requests/by-key/{requestKey:guid}", Everyone),
        new("GET /institutional-vehicle-usages/open", Everyone),
        new("GET /institutional-vehicle-usages/history", TransportationAndAdministrator),
        new("GET /mileage-correction-requests", Everyone),
        new("GET /mileage-correction-requests/{id:int}", Everyone),
        new("GET /mileage-correction-requests/by-key/{requestKey:guid}", Everyone),
        new("GET /event-authorizations", Everyone),
        new("GET /institutional-vehicles", Everyone),
        new("GET /institutional-vehicles/inactive", TransportationAndAdministrator),
        new("GET /institutional-drivers", Everyone),
        new("GET /institutional-drivers/inactive", TransportationAndAdministrator),
        new("GET /campus-drivers", TransportationAndAdministrator),
        new("GET /paper-reconciliation/incidents", Everyone),
        // Names of accounts, only for who types the sheet.
        new("GET /paper-reconciliation/authors", Operation),
        new("GET /paper-reconciliation/imports", Everyone),
        new("GET /operations/daily-summary", Everyone),
        new("GET /audits", TransportationAndAdministrator),
        new("GET /reports/vehicle-movements", TransportationAndAdministrator),
        new("GET /reports/institutional-fleet", TransportationAndAdministrator),
        new("POST /reports/vehicle-movements/pdf", TransportationAndAdministrator, Body: InvalidReport),
        new("POST /reports/institutional-fleet/pdf", TransportationAndAdministrator, Body: InvalidReport),
        new("GET /reports/pdf-confirmation", TransportationAndAdministrator),
        new("POST /reports/vehicle-movements/pdf/confirmation", TransportationAndAdministrator, Body: InvalidReport),
        new("POST /reports/institutional-fleet/pdf/confirmation", TransportationAndAdministrator, Body: InvalidReport),
        new("GET /users", Administrator),
        new("POST /users", Administrator),
        new("DELETE /users/{id:int}", Administrator),
        new("POST /users/{id:int}/reactivation", Administrator),
        new("POST /users/{id:int}/reactivation-with-reset", Administrator),
        new("POST /users/{id:int}/temporary-credential", Administrator),
        new("PUT /users/{id:int}/profile", Administrator)
    ];

    // Session of the caller, not a permission of a profile.
    private static readonly string[] SessionEndpoints =
    [
        "GET /auth/providers", "GET /auth/google/start", "GET /auth/google/complete", "GET /auth/csrf",
        "POST /auth/login", "POST /auth/refresh", "POST /auth/logout", "POST /auth/password"
    ];

    private static CancellationToken Ct => TestContext.Current.CancellationToken;

    [Theory]
    [InlineData(ProfileNames.Doorman)]
    [InlineData(ProfileNames.SecurityGuard)]
    [InlineData(ProfileNames.TransportationDepartment)]
    [InlineData(ProfileNames.Administrator)]
    [InlineData(null)]
    public async Task EachProfileReachesOnlyItsEndpoints(string? profile)
    {
        // Six endpoints share the password limit, which is not what this test measures.
        await using var relaxed = factory.WithWebHostBuilder(builder =>
            builder.UseSetting("RateLimiting:PasswordChangePermitLimit", "100"));
        using var client = relaxed.CreateClient();
        if (profile is not null) await LoginAsync(client, profile);

        var problems = new List<string>();
        foreach (var permission in OperationalWrites.Concat(OtherPermissions))
        {
            using var request = permission.CreateRequest();
            using var response = await client.SendAsync(request, Ct);
            var expected = profile is null
                ? response.StatusCode == HttpStatusCode.Unauthorized
                : permission.Profiles.Contains(profile)
                    ? response.StatusCode is not (HttpStatusCode.Forbidden or HttpStatusCode.Unauthorized) &&
                        (int)response.StatusCode < 500
                    : response.StatusCode == HttpStatusCode.Forbidden;
            if (!expected) problems.Add($"{permission.Endpoint}: {(int)response.StatusCode}");
        }

        Assert.Empty(problems);
    }

    [Fact]
    public void EveryEndpointIsClassifiedAndAdministratorHasNoOperationalWrite()
    {
        var mapped = factory.Services.GetRequiredService<EndpointDataSource>().Endpoints
            .OfType<RouteEndpoint>()
            .SelectMany(endpoint => (endpoint.Metadata.GetMetadata<HttpMethodMetadata>()?.HttpMethods ?? [])
                .Select(method => $"{method} /{endpoint.RoutePattern.RawText!.Trim('/')}"))
            .Where(endpoint => !endpoint.StartsWith("GET /openapi/", StringComparison.Ordinal))
            .Order(StringComparer.Ordinal);
        var classified = OperationalWrites.Concat(OtherPermissions).Select(permission => permission.Endpoint)
            .Concat(SessionEndpoints)
            .Order(StringComparer.Ordinal);

        // A new endpoint must be added to one of the lists above, with the profiles that may use it.
        Assert.Equal(classified, mapped);
        Assert.DoesNotContain(OperationalWrites, permission => permission.Profiles.Contains(ProfileNames.Administrator));
    }

    private async Task LoginAsync(HttpClient client, string profileName)
    {
        using var scope = factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<ControleAcessoVeiculosDbContext>();
        var profile = await db.Perfis.SingleOrDefaultAsync(item => item.Nome == profileName, Ct);
        if (profile is null)
        {
            profile = new Perfil(profileName);
            db.Perfis.Add(profile);
        }

        var suffix = Guid.NewGuid().ToString("N");
        var person = new Pessoa($"Operador fictício {suffix}");
        db.Pessoas.Add(person);
        await db.SaveChangesAsync(Ct);
        var email = $"matrix-{suffix}@example.test";
        var hash = scope.ServiceProvider.GetRequiredService<IPasswordHashService>().Hash(Password);
        db.Usuarios.Add(new Usuario(email, hash, person.Id, profile.Id));
        await db.SaveChangesAsync(Ct);

        using var login = await client.PostAsJsonAsync("/auth/login", new { email, password = Password }, Ct);
        login.EnsureSuccessStatusCode();
        using var body = JsonDocument.Parse(await login.Content.ReadAsStringAsync(Ct));
        client.DefaultRequestHeaders.Authorization =
            new AuthenticationHeaderValue("Bearer", body.RootElement.GetProperty("accessToken").GetString());
    }

    private sealed record Permission(string Endpoint, string[] Profiles, string Query = "", string Body = "{}")
    {
        public HttpRequestMessage CreateRequest()
        {
            var parts = Endpoint.Split(' ');
            var path = string.Join('/', parts[1].Split('/').Select(segment =>
                !segment.StartsWith('{') ? segment
                : segment.EndsWith(":guid}", StringComparison.Ordinal) ? Guid.NewGuid().ToString()
                : int.MaxValue.ToString()));
            var request = new HttpRequestMessage(new HttpMethod(parts[0]), path + Query);
            if (parts[0] is "POST" or "PUT")
                request.Content = new StringContent(Body, new MediaTypeHeaderValue("application/json"));
            return request;
        }
    }
}
