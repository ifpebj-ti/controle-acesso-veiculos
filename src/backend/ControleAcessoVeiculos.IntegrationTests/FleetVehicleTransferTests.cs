using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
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
public sealed class FleetVehicleTransferTests(ApiFactory factory)
{
    private const string Password = "Test-only-password-123!";

    private static CancellationToken Ct => TestContext.Current.CancellationToken;

    [Fact]
    public async Task KnownPlateMovesToTheFleetOnlyAfterConfirmation()
    {
        using var gate = factory.CreateClient();
        await LoginAsync(gate, ProfileNames.Doorman);
        using var manager = factory.CreateClient();
        var managerId = await LoginAsync(manager, ProfileNames.TransportationDepartment);
        var plate = NewPlate();
        var access = await EnterAndExitAsync(gate, plate);
        var identification = $"FROTA-{Guid.NewGuid():N}";
        var request = new { plate, identification, color = "Branco" };

        await AssertRefusalAsync(
            await manager.PostAsJsonAsync("/institutional-vehicles", request, Ct), "fleetTransfer", "Confirme",
            "fleet_transfer_not_confirmed");
        Assert.False((await FindVehicleAsync(access.VehicleId)).EhInstitucional);

        var response = await manager.PostAsJsonAsync("/institutional-vehicles",
            new { plate, identification, color = "Branco", confirmFleetTransfer = true }, Ct);

        Assert.Equal(HttpStatusCode.Created, response.StatusCode);
        var vehicle = (await response.Content.ReadFromJsonAsync<VehicleResponse>(Ct))!;
        Assert.Equal(access.VehicleId, vehicle.Id);
        Assert.Equal(identification.ToUpperInvariant(), vehicle.Identification);
        Assert.Equal("Van", vehicle.VehicleType);
        Assert.Equal("Branco", vehicle.Color);
        Assert.Contains(await ListAsync(gate, "/institutional-vehicles"), item => item.Id == vehicle.Id);

        using var scope = factory.Services.CreateScope();
        var db = Db(scope);
        Assert.True(await db.RegistrosAcesso.AnyAsync(
            item => item.Id == access.Id && item.VeiculoId == vehicle.Id, Ct));
        Assert.True(await db.PessoasVeiculos.AnyAsync(item => item.VeiculoId == vehicle.Id && item.Ativo, Ct));
        var suggestions = await gate.GetStringAsync("/access-records/entry-suggestions?query=" + plate, Ct);
        Assert.Equal("[]", suggestions);

        var audit = Assert.Single(await db.Auditorias
            .Where(item => item.Entidade == nameof(Veiculo) && item.RegistroId == vehicle.Id).ToListAsync(Ct));
        Assert.Equal(TipoAcaoAuditoria.Alteracao, audit.TipoAcao);
        Assert.Equal(managerId, audit.UsuarioId);
        Assert.Contains("institutional", audit.DadosAnteriores);
        Assert.Contains("identification", audit.DadosNovos);
        Assert.DoesNotContain(plate, audit.DadosNovos);
    }

    [Fact]
    public async Task TransferIsRefusedWhileAnAccessIsOpen()
    {
        using var client = factory.CreateClient();
        await LoginAsync(client, ProfileNames.TransportationDepartment);
        using var gate = factory.CreateClient();
        await LoginAsync(gate, ProfileNames.Doorman);
        var plate = NewPlate();
        var access = await EnterAsync(gate, plate);
        var request = new { plate, confirmFleetTransfer = true };

        await AssertRefusalAsync(
            await client.PostAsJsonAsync("/institutional-vehicles", request, Ct), "vehicle", "acesso aberto",
            "vehicle_has_open_access");
        Assert.False((await FindVehicleAsync(access.VehicleId)).EhInstitucional);

        await ExitAsync(gate, access.Id);
        Assert.Equal(HttpStatusCode.Created,
            (await client.PostAsJsonAsync("/institutional-vehicles", request, Ct)).StatusCode);
    }

    // The access is uncommitted when the transfer starts, so only the row lock reveals it.
    [Fact]
    public async Task TransferWaitsForACompetingEntryAndSeesItsAccess()
    {
        using var client = factory.CreateClient();
        var userId = await LoginAsync(client, ProfileNames.TransportationDepartment);
        using var gate = factory.CreateClient();
        await LoginAsync(gate, ProfileNames.Doorman);
        var plate = NewPlate();
        var access = await EnterAndExitAsync(gate, plate);
        using var scope = factory.Services.CreateScope();
        var db = Db(scope);
        var previous = await db.RegistrosAcesso.SingleAsync(item => item.Id == access.Id, Ct);
        await using var transaction = await db.Database.BeginTransactionAsync(Ct);
        await db.Database.ExecuteSqlAsync(
            $"SELECT 1 FROM dbo.veiculos WHERE id = {access.VehicleId} FOR NO KEY UPDATE", Ct);
        db.Add(new RegistroAcesso(previous.VeiculoId, previous.PessoaId, previous.CategoriaAcessoId,
            DateTime.UtcNow, "Atividade fictícia", userId));
        await db.SaveChangesAsync(Ct);

        var request = client.PostAsJsonAsync("/institutional-vehicles",
            new { plate, confirmFleetTransfer = true }, Ct);
        using var timeout = CancellationTokenSource.CreateLinkedTokenSource(Ct);
        timeout.CancelAfter(TimeSpan.FromSeconds(30));
        while (!await db.Database
            .SqlQuery<bool>($"SELECT EXISTS (SELECT 1 FROM pg_locks WHERE NOT granted AND pg_backend_pid() = ANY (pg_blocking_pids(pid))) AS \"Value\"")
            .SingleAsync(timeout.Token))
        {
            Assert.False(request.IsCompleted, "The transfer must wait for the competing entry.");
            await Task.Delay(20, timeout.Token);
        }

        await transaction.CommitAsync(Ct);

        await AssertRefusalAsync(await request, "vehicle", "acesso aberto",
            "vehicle_has_open_access");
        Assert.False((await FindVehicleAsync(access.VehicleId)).EhInstitucional);
    }

    [Fact]
    public async Task TransferIsRefusedWhileACampusDriverUsesTheVehicle()
    {
        using var client = factory.CreateClient();
        await LoginAsync(client, ProfileNames.TransportationDepartment);
        var plate = NewPlate();
        var registration = await client.PostAsJsonAsync("/campus-drivers", new
        {
            name = $"Condutor fictício {Guid.NewGuid():N}",
            affiliation = "Federal",
            birthDate = "1990-01-01",
            birthDateConfirmed = true,
            plate,
            vehicleType = "Van"
        }, Ct);
        Assert.Equal(HttpStatusCode.Created, registration.StatusCode);
        var driver = (await registration.Content.ReadFromJsonAsync<CampusDriverResponse>(Ct))!;
        var request = new { plate, confirmFleetTransfer = true };

        await AssertRefusalAsync(
            await client.PostAsJsonAsync("/institutional-vehicles", request, Ct), "vehicle", "pré-cadastro",
            "vehicle_linked_to_campus_driver");

        (await client.PostAsync($"/campus-drivers/{driver.PersonId}/deactivate", null, Ct)).EnsureSuccessStatusCode();
        Assert.Equal(HttpStatusCode.Created,
            (await client.PostAsJsonAsync("/institutional-vehicles", request, Ct)).StatusCode);
    }

    [Fact]
    public async Task InactiveFleetVehicleIsListedForManagersAndCanBeReactivated()
    {
        using var client = factory.CreateClient();
        await LoginAsync(client, ProfileNames.TransportationDepartment);
        var plate = NewPlate();
        var created = await client.PostAsJsonAsync("/institutional-vehicles",
            new { plate, confirmFleetTransfer = true }, Ct);
        Assert.Equal(HttpStatusCode.Created, created.StatusCode);
        var vehicle = (await created.Content.ReadFromJsonAsync<VehicleResponse>(Ct))!;
        Assert.DoesNotContain(await ListAsync(client, "/institutional-vehicles/inactive"), item => item.Id == vehicle.Id);
        (await client.DeleteAsync($"/institutional-vehicles/{vehicle.Id}", Ct)).EnsureSuccessStatusCode();

        Assert.Contains(await ListAsync(client, "/institutional-vehicles/inactive"), item => item.Id == vehicle.Id);
        await AssertRefusalAsync(
            await client.PostAsJsonAsync("/institutional-vehicles", new { plate }, Ct), "vehicle", "Reative",
            "institutional_vehicle_inactive");

        (await client.PostAsync($"/institutional-vehicles/{vehicle.Id}/reactivation", null, Ct)).EnsureSuccessStatusCode();
        Assert.DoesNotContain(await ListAsync(client, "/institutional-vehicles/inactive"), item => item.Id == vehicle.Id);
        Assert.Contains(await ListAsync(client, "/institutional-vehicles"), item => item.Id == vehicle.Id);
    }

    [Theory]
    [InlineData(ProfileNames.Doorman)]
    [InlineData(ProfileNames.SecurityGuard)]
    public async Task OperatorsCannotTransferOrListInactiveVehicles(string profileName)
    {
        using var client = factory.CreateClient();
        await LoginAsync(client, profileName);
        var plate = NewPlate();
        var access = await EnterAndExitAsync(client, plate);

        Assert.Equal(HttpStatusCode.Forbidden, (await client.PostAsJsonAsync("/institutional-vehicles",
            new { plate, confirmFleetTransfer = true }, Ct)).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden,
            (await client.GetAsync("/institutional-vehicles/inactive", Ct)).StatusCode);
        Assert.False((await FindVehicleAsync(access.VehicleId)).EhInstitucional);

        using var anonymous = factory.CreateClient();
        Assert.Equal(HttpStatusCode.Unauthorized,
            (await anonymous.GetAsync("/institutional-vehicles/inactive", Ct)).StatusCode);
    }

    // The screen crosses the open trips with both lists to warn before a deactivation.
    [Fact]
    public async Task OpenTripsIdentifyVehicleAndDriverAndCanBeReturnedAfterDeactivation()
    {
        using var client = factory.CreateClient();
        await LoginAsync(client, ProfileNames.TransportationDepartment);
        var vehicle = (await (await client.PostAsJsonAsync("/institutional-vehicles", new { plate = NewPlate() }, Ct))
            .Content.ReadFromJsonAsync<VehicleResponse>(Ct))!;
        var driver = (await (await client.PostAsJsonAsync("/institutional-drivers",
                new { name = $"Motorista fictício {Guid.NewGuid():N}" }, Ct))
            .Content.ReadFromJsonAsync<DriverResponse>(Ct))!;
        var departure = await client.PostAsJsonAsync("/institutional-vehicle-usages/departures",
            new { vehicleId = vehicle.Id, driverId = driver.PersonId, departureMileage = 1000, itinerary = "Itinerário fictício" }, Ct);
        Assert.Equal(HttpStatusCode.Created, departure.StatusCode);

        var open = await client.GetFromJsonAsync<List<UsageResponse>>("/institutional-vehicle-usages/open", Ct);
        var trip = Assert.Single(open!, item => item.VehicleId == vehicle.Id && item.DriverId == driver.PersonId);

        (await client.DeleteAsync($"/institutional-vehicles/{vehicle.Id}", Ct)).EnsureSuccessStatusCode();
        (await client.DeleteAsync($"/institutional-drivers/{driver.Id}", Ct)).EnsureSuccessStatusCode();
        Assert.Equal(HttpStatusCode.OK, (await client.PostAsJsonAsync(
            $"/institutional-vehicle-usages/{trip.Id}/returns", new { returnMileage = 1010 }, Ct)).StatusCode);
    }

    private static string NewPlate() => TestPlate.From(Guid.NewGuid().ToString("N"));

    private static async Task AssertRefusalAsync(
        HttpResponseMessage response, string key, string text, string code)
    {
        await ConflictAssert.HasCodeAsync(response, code);
        var body = (await response.Content.ReadFromJsonAsync<ConflictResponse>(Ct))!;
        var error = Assert.Single(body.Errors);
        Assert.Equal(key, error.Key);
        Assert.Contains(text, Assert.Single(error.Value));
    }

    private static async Task<List<VehicleResponse>> ListAsync(HttpClient client, string path) =>
        (await client.GetFromJsonAsync<List<VehicleResponse>>(path, Ct))!;

    private static async Task<AccessResponse> EnterAsync(HttpClient client, string plate)
    {
        var response = await client.PostAsJsonAsync("/access-records/entries", new
        {
            driverName = "Condutor fictício",
            plate,
            objective = "Atividade fictícia",
            categoryName = AccessCategoryNames.Visitor,
            vehicleType = "Van"
        }, Ct);
        Assert.Equal(HttpStatusCode.Created, response.StatusCode);
        return (await response.Content.ReadFromJsonAsync<AccessResponse>(Ct))!;
    }

    private static async Task ExitAsync(HttpClient client, int accessId) =>
        (await client.PostAsync($"/access-records/{accessId}/exit", null, Ct)).EnsureSuccessStatusCode();

    private static async Task<AccessResponse> EnterAndExitAsync(HttpClient client, string plate)
    {
        var access = await EnterAsync(client, plate);
        await ExitAsync(client, access.Id);
        return access;
    }

    private async Task<Veiculo> FindVehicleAsync(int id)
    {
        using var scope = factory.Services.CreateScope();
        return await Db(scope).Veiculos.AsNoTracking().SingleAsync(item => item.Id == id, Ct);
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

    private sealed record VehicleResponse(int Id, string? Identification, string? VehicleType, string? Color);

    private sealed record AccessResponse(int Id, int VehicleId);

    private sealed record DriverResponse(int Id, int PersonId);

    private sealed record CampusDriverResponse(int PersonId);

    private sealed record UsageResponse(int Id, int VehicleId, int DriverId);

    private sealed record TokenResponse(string AccessToken);

    private sealed record ConflictResponse(Dictionary<string, string[]> Errors);
}
