using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json;
using ControleAcessoVeiculos.Application.AccessRecords;
using ControleAcessoVeiculos.Application.Authentication;
using ControleAcessoVeiculos.Application.Authorization;
using ControleAcessoVeiculos.Domain.Entities;
using ControleAcessoVeiculos.Domain.Enums;
using ControleAcessoVeiculos.Infrastructure.Data;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;

namespace ControleAcessoVeiculos.IntegrationTests;

[Collection(IntegrationTestCollection.Name)]
public sealed class VehicleTypeCorrectionTests(ApiFactory factory)
{
    private const string Password = "Test-only-password-123!";
    private const string Reason = "Tipo informado errado na entrada";

    private static CancellationToken Ct => TestContext.Current.CancellationToken;

    [Fact]
    public async Task ManagersCorrectTheTypeFoundInTheHistory()
    {
        using var gate = factory.CreateClient();
        await LoginAsync(gate, ProfileNames.Doorman);
        using var manager = factory.CreateClient();
        var managerId = await LoginAsync(manager, ProfileNames.TransportationDepartment);
        var plate = NewPlate();
        var access = await EnterAsync(gate, plate, "Van");
        await ExitAsync(gate, access.Id);
        var history = await manager.GetFromJsonAsync<HistoryResponse>("/access-records/history?plate=" + plate, Ct);
        var found = Assert.Single(history!.Items);
        Assert.Equal("Van", found.VehicleType);

        var response = await CorrectAsync(manager, found.VehicleId, found.VehicleType, " Automóvel ");

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        Assert.Equal(new TypeResponse(found.VehicleId, "Automóvel"),
            await response.Content.ReadFromJsonAsync<TypeResponse>(Ct));
        var audit = Assert.Single(await AuditsAsync(found.VehicleId));
        Assert.Equal(managerId, audit.UsuarioId);
        Assert.Equal(TipoAcaoAuditoria.Alteracao, audit.TipoAcao);
        Assert.Equal("Van", ReadJson(audit.DadosAnteriores, "vehicleType"));
        Assert.Equal("Automóvel", ReadJson(audit.DadosNovos, "vehicleType"));
        Assert.Equal(Reason, ReadJson(audit.DadosNovos, "reason"));
        Assert.DoesNotContain(plate, audit.DadosNovos);

        // The refused pre-registration of the same plate becomes possible.
        var registration = await manager.PostAsJsonAsync("/campus-drivers", new
        {
            name = $"Condutor fictício {Guid.NewGuid():N}",
            affiliation = "Federal",
            birthDate = "1990-01-01",
            birthDateConfirmed = true,
            plate,
            vehicleType = "Automóvel"
        }, Ct);
        Assert.Equal(HttpStatusCode.Created, registration.StatusCode);

        // The gatehouse still cannot replace a stored type.
        Assert.Equal("Automóvel", (await EnterAsync(gate, plate, "Van")).VehicleType);
    }

    [Theory]
    [InlineData(ProfileNames.Doorman)]
    [InlineData(ProfileNames.SecurityGuard)]
    [InlineData(ProfileNames.Administrator)]
    public async Task OtherProfilesCannotCorrectTheType(string profileName)
    {
        using var client = factory.CreateClient();
        await LoginAsync(client, profileName);
        using var anonymous = factory.CreateClient();
        var vehicleId = await SeedVehicleAsync("Van");

        Assert.Equal(HttpStatusCode.Forbidden, (await CorrectAsync(client, vehicleId, "Van", "Automóvel")).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized,
            (await CorrectAsync(anonymous, vehicleId, "Van", "Automóvel")).StatusCode);

        Assert.Equal("Van", await ReadTypeAsync(vehicleId));
        Assert.Empty(await AuditsAsync(vehicleId));
    }

    [Fact]
    public async Task InvalidStaleFleetAndUnknownRequestsChangeNothing()
    {
        using var client = factory.CreateClient();
        await LoginAsync(client, ProfileNames.TransportationDepartment);
        var vehicleId = await SeedVehicleAsync("Van");
        var fleetId = await SeedVehicleAsync("Van", institutional: true);

        Assert.Equal(HttpStatusCode.BadRequest,
            (await CorrectAsync(client, vehicleId, "Van", "Automóvel", "motivo\0 com nulo")).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await CorrectAsync(client, vehicleId, "Van", "Van")).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await CorrectAsync(client, int.MaxValue, "Van", "Automóvel")).StatusCode);
        await AssertConflictAsync(
            await CorrectAsync(client, vehicleId, "Motocicleta", "Automóvel"), "currentVehicleType", "mudou",
            "vehicle_type_changed");
        await AssertConflictAsync(
            await CorrectAsync(client, vehicleId, null, "Automóvel"), "currentVehicleType", "mudou",
            "vehicle_type_changed");
        await AssertConflictAsync(await CorrectAsync(client, fleetId, "Van", "Automóvel"), "vehicle", "frota",
            "vehicle_belongs_to_fleet");

        Assert.Equal("Van", await ReadTypeAsync(vehicleId));
        Assert.Equal("Van", await ReadTypeAsync(fleetId));
        Assert.Empty(await AuditsAsync(vehicleId));
        Assert.Empty(await AuditsAsync(fleetId));
    }

    [Fact]
    public async Task ConcurrentCorrectionsApplyOnlyOne()
    {
        using var client = factory.CreateClient();
        await LoginAsync(client, ProfileNames.TransportationDepartment);
        var vehicleId = await SeedVehicleAsync("Van");

        var responses = await Task.WhenAll(Enumerable.Range(1, 5).Select(item =>
            CorrectAsync(client, vehicleId, "Van", $"Tipo {item}")));

        Assert.Single(responses, item => item.StatusCode == HttpStatusCode.OK);
        Assert.Equal(4, responses.Count(item => item.StatusCode == HttpStatusCode.Conflict));
        var audit = Assert.Single(await AuditsAsync(vehicleId));
        Assert.Equal(await ReadTypeAsync(vehicleId), ReadJson(audit.DadosNovos, "vehicleType"));
    }

    [Fact]
    public async Task OpenAccessInATypeQuotaBlocksTheCorrectionUntilTheExit()
    {
        using var client = factory.CreateClient();
        await LoginAsync(client, ProfileNames.TransportationDepartment);
        using var gate = factory.CreateClient();
        await LoginAsync(gate, ProfileNames.Doorman);
        var plate = NewPlate();
        var eventId = await CreateEventAsync(client, "Van", "Automóvel");
        var access = await EnterAsync(gate, plate, "Van", eventId);

        await AssertConflictAsync(
            await CorrectAsync(client, access.VehicleId, "Van", "Automóvel"), "vehicle", "vaga de evento",
            "vehicle_occupies_event_quota");
        // The rule compares types without case, so this change keeps the slot right.
        Assert.Equal(HttpStatusCode.OK, (await CorrectAsync(client, access.VehicleId, "Van", "VAN")).StatusCode);

        await ExitAsync(gate, access.Id);
        Assert.Equal(HttpStatusCode.OK, (await CorrectAsync(client, access.VehicleId, "VAN", "Automóvel")).StatusCode);
        var returned = await EnterAsync(gate, plate, "Van", eventId);
        Assert.NotEqual(access.EventVehicleRuleId, returned.EventVehicleRuleId);
        // The single van slot is free again and the car slot is taken.
        await EnterAsync(gate, NewPlate(), "Van", eventId);
        Assert.Equal(HttpStatusCode.Conflict,
            (await PostEntryAsync(gate, NewPlate(), "Automóvel", eventId)).StatusCode);
    }

    [Theory]
    [InlineData(false)]
    [InlineData(true)]
    public async Task OpenAccessOutsideTypeQuotasDoesNotBlockTheCorrection(bool plateRule)
    {
        using var client = factory.CreateClient();
        await LoginAsync(client, ProfileNames.TransportationDepartment);
        using var gate = factory.CreateClient();
        await LoginAsync(gate, ProfileNames.Doorman);
        var plate = NewPlate();
        int? eventId = plateRule ? await CreateEventAsync(client, "Van", plate: plate) : null;
        var access = await EnterAsync(gate, plate, "Van", eventId);

        var response = await CorrectAsync(client, access.VehicleId, "Van", "Automóvel");

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        var open = await client.GetFromJsonAsync<List<AccessResponse>>("/access-records/open", Ct);
        var current = Assert.Single(open!, item => item.Id == access.Id);
        Assert.Equal("Automóvel", current.VehicleType);
        Assert.Equal(access.EventVehicleRuleId, current.EventVehicleRuleId);
    }

    // The entry is uncommitted when the correction starts, so only the row lock reveals it.
    [Fact]
    public async Task CorrectionWaitsForACompetingEventEntry()
    {
        using var client = factory.CreateClient();
        var userId = await LoginAsync(client, ProfileNames.TransportationDepartment);
        using var gate = factory.CreateClient();
        await LoginAsync(gate, ProfileNames.Doorman);
        var plate = NewPlate();
        var eventId = await CreateEventAsync(client, "Van");
        var access = await EnterAsync(gate, plate, "Van", eventId);
        await ExitAsync(gate, access.Id);
        using var scope = factory.Services.CreateScope();
        var db = Db(scope);
        var previous = await db.RegistrosAcesso.AsNoTracking().SingleAsync(item => item.Id == access.Id, Ct);
        await using var transaction = await db.Database.BeginTransactionAsync(Ct);
        await db.Database.ExecuteSqlAsync(
            $"SELECT 1 FROM dbo.veiculos WHERE id = {access.VehicleId} FOR NO KEY UPDATE", Ct);
        db.Add(new RegistroAcesso(previous.VeiculoId, previous.PessoaId, previous.CategoriaAcessoId,
            DateTime.UtcNow, "Atividade fictícia", userId, null, previous.AutorizacaoVeiculoEventoId));
        await db.SaveChangesAsync(Ct);

        var request = CorrectAsync(client, access.VehicleId, "Van", "Automóvel");
        using var timeout = CancellationTokenSource.CreateLinkedTokenSource(Ct);
        timeout.CancelAfter(TimeSpan.FromSeconds(30));
        while (!await db.Database
            .SqlQuery<bool>($"SELECT EXISTS (SELECT 1 FROM pg_locks WHERE NOT granted AND pg_backend_pid() = ANY (pg_blocking_pids(pid))) AS \"Value\"")
            .SingleAsync(timeout.Token))
        {
            Assert.False(request.IsCompleted, "The correction must wait for the competing entry.");
            await Task.Delay(20, timeout.Token);
        }

        await transaction.CommitAsync(Ct);

        await AssertConflictAsync(await request, "vehicle", "vaga de evento",
            "vehicle_occupies_event_quota");
        Assert.Equal("Van", await ReadTypeAsync(access.VehicleId));
    }

    private static string NewPlate() => TestPlate.From(Guid.NewGuid().ToString("N"));

    private static Task<HttpResponseMessage> CorrectAsync(
        HttpClient client, int vehicleId, string? current, string type, string reason = Reason) =>
        client.PutAsJsonAsync($"/vehicles/{vehicleId}/type",
            new { currentVehicleType = current, vehicleType = type, reason }, Ct);

    private static async Task AssertConflictAsync(
        HttpResponseMessage response, string key, string text, string code)
    {
        await ConflictAssert.HasCodeAsync(response, code);
        using var body = JsonDocument.Parse(await response.Content.ReadAsStringAsync(Ct));
        var error = Assert.Single(body.RootElement.GetProperty("errors").EnumerateObject());
        Assert.Equal(key, error.Name);
        Assert.Contains(text, error.Value[0].GetString());
    }

    private static string? ReadJson(string? json, string property)
    {
        using var document = JsonDocument.Parse(json!);
        return document.RootElement.GetProperty(property).GetString();
    }

    private static Task<HttpResponseMessage> PostEntryAsync(
        HttpClient client, string plate, string vehicleType, int? eventAuthorizationId) =>
        client.PostAsJsonAsync("/access-records/entries", new
        {
            driverName = "Condutor fictício",
            plate,
            objective = "Atividade fictícia",
            categoryName = eventAuthorizationId is null ? AccessCategoryNames.Visitor : AccessCategoryNames.Event,
            vehicleType,
            eventAuthorizationId
        }, Ct);

    private static async Task<AccessResponse> EnterAsync(
        HttpClient client, string plate, string vehicleType, int? eventAuthorizationId = null)
    {
        var response = await PostEntryAsync(client, plate, vehicleType, eventAuthorizationId);
        Assert.Equal(HttpStatusCode.Created, response.StatusCode);
        return (await response.Content.ReadFromJsonAsync<AccessResponse>(Ct))!;
    }

    private static async Task ExitAsync(HttpClient client, int accessId) =>
        (await client.PostAsync($"/access-records/{accessId}/exit", null, Ct)).EnsureSuccessStatusCode();

    private static async Task<int> CreateEventAsync(
        HttpClient client, string type, string? otherType = null, string? plate = null)
    {
        var rules = new List<object> { new { vehicleType = type, quantity = 1, plate } };
        if (otherType is not null)
            rules.Add(new { vehicleType = otherType, quantity = 1, plate = (string?)null });
        var response = await client.PostAsJsonAsync("/event-authorizations", new
        {
            name = $"Evento fictício {Guid.NewGuid():N}",
            responsible = "Coordenação de Teste",
            responsibleContact = "+55 81 99999-0000",
            startsAtUtc = DateTimeOffset.UtcNow.AddMinutes(-5),
            endsAtUtc = DateTimeOffset.UtcNow.AddDays(1),
            area = "Área de teste",
            overnightAllowed = true,
            parkingLocation = "Externo",
            vehicleRules = rules
        }, Ct);
        Assert.Equal(HttpStatusCode.Created, response.StatusCode);
        return (await response.Content.ReadFromJsonAsync<IdResponse>(Ct))!.Id;
    }

    private async Task<int> SeedVehicleAsync(string type, bool institutional = false)
    {
        using var scope = factory.Services.CreateScope();
        var db = Db(scope);
        var vehicle = new Veiculo(NewPlate(), type, null, institutional);
        db.Add(vehicle);
        await db.SaveChangesAsync(Ct);
        return vehicle.Id;
    }

    private async Task<string?> ReadTypeAsync(int vehicleId)
    {
        using var scope = factory.Services.CreateScope();
        return (await Db(scope).Veiculos.AsNoTracking().SingleAsync(item => item.Id == vehicleId, Ct)).Tipo;
    }

    private async Task<List<Auditoria>> AuditsAsync(int vehicleId)
    {
        using var scope = factory.Services.CreateScope();
        return await Db(scope).Auditorias.AsNoTracking()
            .Where(item => item.Entidade == nameof(Veiculo) && item.RegistroId == vehicleId)
            .ToListAsync(Ct);
    }

    private async Task<int> LoginAsync(HttpClient client, string role)
    {
        using var scope = factory.Services.CreateScope();
        var db = Db(scope);
        var hasher = scope.ServiceProvider.GetRequiredService<IPasswordHashService>();
        var profile = await db.Perfis.SingleOrDefaultAsync(item => item.Nome == role, Ct);
        if (profile is null)
        {
            profile = new Perfil(role);
            db.Add(profile);
        }

        var person = new Pessoa("Operador fictício");
        db.Add(person);
        await db.SaveChangesAsync(Ct);
        var email = $"{Guid.NewGuid():N}@example.test";
        var user = new Usuario(email, hasher.Hash(Password), person.Id, profile.Id);
        db.Add(user);
        await db.SaveChangesAsync(Ct);
        var login = await client.PostAsJsonAsync("/auth/login", new { email, password = Password }, Ct);
        login.EnsureSuccessStatusCode();
        var token = (await login.Content.ReadFromJsonAsync<TokenResponse>(Ct))!;
        client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", token.AccessToken);
        return user.Id;
    }

    private static ControleAcessoVeiculosDbContext Db(IServiceScope scope) =>
        scope.ServiceProvider.GetRequiredService<ControleAcessoVeiculosDbContext>();

    private sealed record IdResponse(int Id);

    private sealed record TokenResponse(string AccessToken);

    private sealed record TypeResponse(int VehicleId, string VehicleType);

    private sealed record HistoryResponse(List<AccessResponse> Items);

    private sealed record AccessResponse(int Id, int VehicleId, string? VehicleType, int? EventVehicleRuleId);
}
