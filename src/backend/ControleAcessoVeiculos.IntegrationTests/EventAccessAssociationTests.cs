using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using ControleAcessoVeiculos.Application.AccessRecords;
using ControleAcessoVeiculos.Application.Authentication;
using ControleAcessoVeiculos.Application.Authorization;
using ControleAcessoVeiculos.Domain.Entities;
using ControleAcessoVeiculos.Infrastructure.Data;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;

namespace ControleAcessoVeiculos.IntegrationTests;

[Collection(IntegrationTestCollection.Name)]
public sealed class EventAccessAssociationTests(ApiFactory factory)
{
    private const string Password = "Test-only-password-123!";

    [Fact]
    public async Task SpecificPlateTakesPrecedenceAndExitRestoresCapacityForItsReturn()
    {
        using var client = await CreateClientAsync(ProfileNames.TransportationDepartment);
        using var gate = await CreateClientAsync(ProfileNames.Doorman);
        var suffix = Guid.NewGuid().ToString("N")[..8].ToUpperInvariant();
        var plate = TestPlate.From(suffix);
        var eventAuthorization = await CreateEventAsync(
            client,
            [
                new { vehicleType = "Automóvel", quantity = 1, plate },
                new { vehicleType = "Automóvel", quantity = 2, plate = (string?)null }
            ]);

        var response = await RegisterEntryAsync(
            gate,
            plate,
            "Automóvel",
            eventAuthorization.Id);
        var access = await response.Content.ReadFromJsonAsync<AccessRecordResponse>(cancellationToken: TestContext.Current.CancellationToken);

        Assert.Equal(HttpStatusCode.Created, response.StatusCode);
        Assert.NotNull(access);
        Assert.Equal(eventAuthorization.Id, access.EventAuthorizationId);
        Assert.Equal(eventAuthorization.Name, access.EventAuthorizationName);
        Assert.NotNull(access.EventVehicleRuleId);

        var current = await FindEventAsync(client, eventAuthorization.Name);
        var plateRule = Assert.Single(current.VehicleRules, rule => rule.Plate == plate);
        var quotaRule = Assert.Single(current.VehicleRules, rule => rule.Plate is null);
        AssertUsage(plateRule, present: 1, remaining: 0, totalEntries: 1);
        AssertUsage(quotaRule, present: 0, remaining: 2, totalEntries: 0);

        (await gate.PostAsync($"/access-records/{access.Id}/exit", null, TestContext.Current.CancellationToken))
            .EnsureSuccessStatusCode();
        AssertUsage(
            await FindRuleAsync(client, eventAuthorization.Name, plate),
            present: 0,
            remaining: 1,
            totalEntries: 1);

        var returned = await EnterAsync(gate, plate, "Automóvel", eventAuthorization.Id);
        Assert.Equal(plateRule.Id, returned.EventVehicleRuleId);
        AssertUsage(
            await FindRuleAsync(client, eventAuthorization.Name, plate),
            present: 1,
            remaining: 0,
            totalEntries: 2);

        // The type rule is untouched by the trips of the authorized plate.
        AssertUsage(
            await FindRuleAsync(client, eventAuthorization.Name, plate: null),
            present: 0,
            remaining: 2,
            totalEntries: 0);
        await AssertConflictAsync(
            await RegisterEntryAsync(gate, plate, "Automóvel", eventAuthorization.Id),
            "acesso aberto",
            "vehicle_has_open_access");

        var history = await client.GetFromJsonAsync<AccessHistoryResponse>($"/access-records/history?plate={plate}", cancellationToken: TestContext.Current.CancellationToken);
        Assert.Contains(history!.Items, item =>
            item.Id == access.Id &&
            item.EventAuthorizationId == eventAuthorization.Id &&
            item.EventVehicleRuleId == plateRule.Id);
    }

    [Fact]
    public async Task ConcurrentEntriesCannotExceedVehicleTypeQuota()
    {
        using var client = await CreateClientAsync(ProfileNames.TransportationDepartment);
        using var gate = await CreateClientAsync(ProfileNames.Doorman);
        var suffix = Guid.NewGuid().ToString("N")[..8].ToUpperInvariant();
        var eventAuthorization = await CreateEventAsync(
            client,
            [new { vehicleType = "Van", quantity = 1, plate = (string?)null }]);

        var responses = await Task.WhenAll(
            RegisterEntryAsync(gate, TestPlate.From($"A{suffix}"), "Van", eventAuthorization.Id),
            RegisterEntryAsync(gate, TestPlate.From($"B{suffix}"), "Van", eventAuthorization.Id));

        Assert.Single(responses, item => item.StatusCode == HttpStatusCode.Created);
        await ConflictAssert.HasCodeAsync(
            Assert.Single(responses, item => item.StatusCode == HttpStatusCode.Conflict),
            "event_quota_exceeded");
        var current = await FindEventAsync(client, eventAuthorization.Name);
        var rule = Assert.Single(current.VehicleRules);
        AssertUsage(rule, present: 1, remaining: 0, totalEntries: 1);

        var changedRules = await client.PutAsJsonAsync($"/event-authorizations/{eventAuthorization.Id}", EventRequest(
                eventAuthorization.Name,
                eventAuthorization.StartsAtUtc,
                eventAuthorization.EndsAtUtc,
                [new { vehicleType = "Van", quantity = 2, plate = (string?)null }]), cancellationToken: TestContext.Current.CancellationToken);
        Assert.Equal(HttpStatusCode.OK, changedRules.StatusCode);
    }

    [Fact]
    public async Task EventAssociationRejectsMissingInactiveOutsideAndUnauthorizedEvents()
    {
        using var client = await CreateClientAsync(ProfileNames.TransportationDepartment);
        using var gate = await CreateClientAsync(ProfileNames.Doorman);
        var suffix = Guid.NewGuid().ToString("N")[..8].ToUpperInvariant();
        var missing = await RegisterEntryAsync(
            gate,
            TestPlate.From($"M{suffix}"),
            "Van",
            int.MaxValue);
        await ConflictAssert.HasCodeAsync(missing, "event_authorization_not_found");

        var future = await CreateEventAsync(
            client,
            [new { vehicleType = "Van", quantity = 2, plate = (string?)null }],
            DateTimeOffset.UtcNow.AddDays(2),
            DateTimeOffset.UtcNow.AddDays(3));
        var outside = await RegisterEntryAsync(
            gate,
            TestPlate.From($"F{suffix}"),
            "Van",
            future.Id);
        await ConflictAssert.HasCodeAsync(outside, "event_outside_window");

        var active = await CreateEventAsync(
            client,
            [new { vehicleType = "Ônibus", quantity = 2, plate = (string?)null }]);
        var unauthorized = await RegisterEntryAsync(
            gate,
            TestPlate.From($"U{suffix}"),
            "Motocicleta",
            active.Id);
        await ConflictAssert.HasCodeAsync(unauthorized, "event_vehicle_not_authorized");

        (await client.DeleteAsync($"/event-authorizations/{active.Id}", TestContext.Current.CancellationToken))
            .EnsureSuccessStatusCode();
        var inactive = await RegisterEntryAsync(
            gate,
            TestPlate.From($"I{suffix}"),
            "Ônibus",
            active.Id);
        await ConflictAssert.HasCodeAsync(inactive, "event_authorization_cancelled");
    }

    [Fact]
    public async Task VehicleTypeQuotaLimitsVehiclesPresentAtTheSameTime()
    {
        using var client = await CreateClientAsync(ProfileNames.TransportationDepartment);
        using var gate = await CreateClientAsync(ProfileNames.Doorman);
        var suffix = Guid.NewGuid().ToString("N")[..8].ToUpperInvariant();
        var eventAuthorization = await CreateEventAsync(
            client,
            [new { vehicleType = "Van", quantity = 2, plate = (string?)null }]);
        var thirdPlate = TestPlate.From($"C{suffix}");

        var first = await EnterAsync(gate, TestPlate.From($"A{suffix}"), "Van", eventAuthorization.Id);
        await EnterAsync(gate, TestPlate.From($"B{suffix}"), "Van", eventAuthorization.Id);
        await AssertConflictAsync(
            await RegisterEntryAsync(gate, thirdPlate, "Van", eventAuthorization.Id),
            "cota",
            "event_quota_exceeded");

        await ExitAsync(gate, first.Id);
        AssertUsage(await FindRuleAsync(client, eventAuthorization.Name, null), present: 1, remaining: 1, totalEntries: 2);

        // The freed slot may be taken by another vehicle of the same type.
        await EnterAsync(gate, thirdPlate, "Van", eventAuthorization.Id);
        await AssertConflictAsync(
            await RegisterEntryAsync(gate, first.Plate, "Van", eventAuthorization.Id),
            "cota",
            "event_quota_exceeded");
        AssertUsage(await FindRuleAsync(client, eventAuthorization.Name, null), present: 2, remaining: 0, totalEntries: 3);
    }

    [Fact]
    public async Task ConcurrentEntriesTakeAFreedLastSlotOnlyOnce()
    {
        using var client = await CreateClientAsync(ProfileNames.TransportationDepartment);
        using var gate = await CreateClientAsync(ProfileNames.Doorman);
        var eventAuthorization = await CreateEventAsync(
            client,
            [new { vehicleType = "Van", quantity = 2, plate = (string?)null }]);
        await EnterAsync(gate, NewPlate(), "Van", eventAuthorization.Id);
        var leaving = await EnterAsync(gate, NewPlate(), "Van", eventAuthorization.Id);
        await ExitAsync(gate, leaving.Id);

        var responses = await Task.WhenAll(Enumerable.Range(0, 5).Select(_ =>
            RegisterEntryAsync(gate, NewPlate(), "Van", eventAuthorization.Id)));

        Assert.Single(responses, item => item.StatusCode == HttpStatusCode.Created);
        Assert.Equal(4, responses.Count(item => item.StatusCode == HttpStatusCode.Conflict));
        AssertUsage(await FindRuleAsync(client, eventAuthorization.Name, null), present: 2, remaining: 0, totalEntries: 3);
    }

    [Fact]
    public async Task ExceptionalClosureWithoutObservedExitFreesTheSlot()
    {
        using var client = await CreateClientAsync(ProfileNames.TransportationDepartment);
        using var gate = await CreateClientAsync(ProfileNames.Doorman);
        var plate = NewPlate();
        var eventAuthorization = await CreateEventAsync(
            client,
            [new { vehicleType = "Van", quantity = 1, plate }]);
        var access = await EnterAsync(gate, plate, "Van", eventAuthorization.Id);

        (await gate.PostAsJsonAsync($"/access-records/{access.Id}/exceptional-closure", new
        {
            reason = "RegistroDeSaidaOmitido",
            observation = "Saída fictícia confirmada posteriormente pela portaria."
        }, TestContext.Current.CancellationToken)).EnsureSuccessStatusCode();

        AssertUsage(await FindRuleAsync(client, eventAuthorization.Name, plate), present: 0, remaining: 1, totalEntries: 1);
        await EnterAsync(gate, plate, "Van", eventAuthorization.Id);
    }

    [Fact]
    public async Task ReturnIsRefusedAfterTheEventEndsButExitRemainsPossible()
    {
        using var client = await CreateClientAsync(ProfileNames.TransportationDepartment);
        using var gate = await CreateClientAsync(ProfileNames.Doorman);
        var eventAuthorization = await CreateEventAsync(
            client,
            [new { vehicleType = "Van", quantity = 3, plate = (string?)null }]);
        var left = await EnterAsync(gate, NewPlate(), "Van", eventAuthorization.Id);
        var present = await EnterAsync(gate, NewPlate(), "Van", eventAuthorization.Id);
        await ExitAsync(gate, left.Id);

        using (var scope = factory.Services.CreateScope())
        {
            var dbContext = scope.ServiceProvider.GetRequiredService<ControleAcessoVeiculosDbContext>();
            var ended = DateTime.UtcNow.AddSeconds(-1);
            await dbContext.EventosAcesso
                .Where(item => item.Id == eventAuthorization.Id)
                .ExecuteUpdateAsync(
                    update => update.SetProperty(item => item.Fim, ended),
                    TestContext.Current.CancellationToken);
        }

        await AssertConflictAsync(
            await RegisterEntryAsync(gate, left.Plate, "Van", eventAuthorization.Id),
            "janela",
            "event_outside_window");
        await ExitAsync(gate, present.Id);
    }

    [Fact]
    public async Task ReturnIsRefusedAfterCancellation()
    {
        using var client = await CreateClientAsync(ProfileNames.TransportationDepartment);
        using var gate = await CreateClientAsync(ProfileNames.Doorman);
        var plate = NewPlate();
        var eventAuthorization = await CreateEventAsync(
            client,
            [new { vehicleType = "Van", quantity = 2, plate = (string?)null }]);
        var access = await EnterAsync(gate, plate, "Van", eventAuthorization.Id);
        await ExitAsync(gate, access.Id);

        (await client.DeleteAsync($"/event-authorizations/{eventAuthorization.Id}", TestContext.Current.CancellationToken))
            .EnsureSuccessStatusCode();
        await AssertConflictAsync(
            await RegisterEntryAsync(gate, plate, "Van", eventAuthorization.Id),
            "cancelada",
            "event_authorization_cancelled");
    }

    [Fact]
    public async Task FilledTypeDecidesTheQuotaOfTheNextTrips()
    {
        using var client = await CreateClientAsync(ProfileNames.TransportationDepartment);
        using var gate = await CreateClientAsync(ProfileNames.Doorman);
        var plate = NewPlate();
        using (var scope = factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<ControleAcessoVeiculosDbContext>();
            db.Veiculos.Add(new Veiculo(plate, null, null, false));
            await db.SaveChangesAsync(TestContext.Current.CancellationToken);
        }

        var eventAuthorization = await CreateEventAsync(
            client,
            [
                new { vehicleType = "Van", quantity = 1, plate = (string?)null },
                new { vehicleType = "Automóvel", quantity = 1, plate = (string?)null }
            ]);

        var first = await EnterAsync(gate, plate, "Van", eventAuthorization.Id);
        await ExitAsync(gate, first.Id);

        // Declaring another type later must not move the vehicle to the other quota.
        var second = await EnterAsync(gate, plate, "Automóvel", eventAuthorization.Id);
        Assert.Equal(first.EventVehicleRuleId, second.EventVehicleRuleId);
        await AssertConflictAsync(
            await RegisterEntryAsync(gate, NewPlate(), "Van", eventAuthorization.Id),
            "cota",
            "event_quota_exceeded");
    }

    private static string NewPlate() => TestPlate.From(Guid.NewGuid().ToString("N"));

    private static void AssertUsage(
        EventVehicleRuleResponse rule,
        int present,
        int remaining,
        int totalEntries)
    {
        Assert.Equal(present, rule.PresentQuantity);
        Assert.Equal(remaining, rule.RemainingQuantity);
        Assert.Equal(totalEntries, rule.TotalEntries);
        Assert.Equal(totalEntries, rule.ConsumedQuantity);
    }

    private static async Task AssertConflictAsync(
        HttpResponseMessage response, string expectedText, string code)
    {
        await ConflictAssert.HasCodeAsync(response, code);
        using var body = System.Text.Json.JsonDocument.Parse(
            await response.Content.ReadAsStringAsync(TestContext.Current.CancellationToken));
        Assert.Contains(expectedText, body.RootElement.ToString());
    }

    private static async Task<AccessRecordResponse> EnterAsync(
        HttpClient client,
        string plate,
        string vehicleType,
        int eventAuthorizationId)
    {
        var response = await RegisterEntryAsync(client, plate, vehicleType, eventAuthorizationId);
        Assert.Equal(HttpStatusCode.Created, response.StatusCode);
        return (await response.Content.ReadFromJsonAsync<AccessRecordResponse>())!;
    }

    private static async Task ExitAsync(HttpClient client, int accessRecordId) =>
        (await client.PostAsync($"/access-records/{accessRecordId}/exit", null, TestContext.Current.CancellationToken))
            .EnsureSuccessStatusCode();

    private static async Task<EventVehicleRuleResponse> FindRuleAsync(
        HttpClient client,
        string eventName,
        string? plate) =>
        Assert.Single((await FindEventAsync(client, eventName)).VehicleRules, rule => rule.Plate == plate);

    private async Task<HttpClient> CreateClientAsync(string profileName)
    {
        var (_, email) = await CreateUserAsync(profileName, Password);
        var client = factory.CreateClient();
        await AuthenticateClientAsync(client, email, Password);
        return client;
    }

    private static Task<HttpResponseMessage> RegisterEntryAsync(
        HttpClient client,
        string plate,
        string vehicleType,
        int eventAuthorizationId) =>
        client.PostAsJsonAsync("/access-records/entries", new
        {
            driverName = $"Condutor {plate}",
            plate,
            objective = "Participação em evento",
            categoryName = AccessCategoryNames.Event,
            vehicleType,
            eventAuthorizationId
        });

    private static async Task<EventAuthorizationResponse> CreateEventAsync(
        HttpClient client,
        object[] rules,
        DateTimeOffset? startsAtUtc = null,
        DateTimeOffset? endsAtUtc = null)
    {
        var name = $"Evento {Guid.NewGuid():N}";
        var start = startsAtUtc ?? DateTimeOffset.UtcNow.AddMinutes(-5);
        var end = endsAtUtc ?? DateTimeOffset.UtcNow.AddDays(1);
        var response = await client.PostAsJsonAsync(
            "/event-authorizations",
            EventRequest(name, start, end, rules));
        var result = await response.Content.ReadFromJsonAsync<EventAuthorizationResponse>();
        response.EnsureSuccessStatusCode();
        return Assert.IsType<EventAuthorizationResponse>(result);
    }

    private static object EventRequest(
        string name,
        DateTimeOffset startsAtUtc,
        DateTimeOffset endsAtUtc,
        object[] rules) =>
        new
        {
            name,
            responsible = "Coordenação de Teste",
            responsibleContact = "+55 81 99999-0000",
            startsAtUtc,
            endsAtUtc,
            area = "Área de teste",
            overnightAllowed = true,
            parkingLocation = "Externo",
            vehicleRules = rules
        };

    private static object EventRequest(
        string name,
        DateTime startsAtUtc,
        DateTime endsAtUtc,
        object[] rules) =>
        EventRequest(
            name,
            new DateTimeOffset(startsAtUtc, TimeSpan.Zero),
            new DateTimeOffset(endsAtUtc, TimeSpan.Zero),
            rules);

    private static async Task<EventAuthorizationResponse> FindEventAsync(
        HttpClient client,
        string name)
    {
        var page = await client.GetFromJsonAsync<EventAuthorizationPage>(
            $"/event-authorizations?name={Uri.EscapeDataString(name)}");
        return Assert.Single(page!.Items, item => item.Name == name);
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
        var email = $"event-access-{suffix}@example.test";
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

    private sealed record LoginResponse(string AccessToken, DateTime ExpiresAtUtc);

    private sealed record EventVehicleRuleResponse(
        int Id,
        string VehicleType,
        int Quantity,
        string? Plate,
        int ConsumedQuantity,
        int RemainingQuantity,
        int PresentQuantity,
        int TotalEntries);

    private sealed record EventAuthorizationResponse(
        int Id,
        string Name,
        DateTime StartsAtUtc,
        DateTime EndsAtUtc,
        IReadOnlyList<EventVehicleRuleResponse> VehicleRules);

    private sealed record EventAuthorizationPage(
        IReadOnlyList<EventAuthorizationResponse> Items,
        int Page,
        int PageSize,
        int TotalCount,
        int TotalPages);

    private sealed record AccessRecordResponse(
        int Id,
        string Plate,
        string Status,
        int? EventAuthorizationId,
        string? EventAuthorizationName,
        int? EventVehicleRuleId);

    private sealed record AccessHistoryResponse(
        IReadOnlyList<AccessRecordResponse> Items,
        int Page,
        int PageSize,
        int TotalCount,
        int TotalPages);
}
