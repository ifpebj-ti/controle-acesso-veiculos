using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using ControleAcessoVeiculos.API.Endpoints;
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
public sealed class FleetAccessContradictionTests(ApiFactory factory)
{
    private const string Password = "Test-only-password-123!";
    private const string FleetUsageMessage =
        "O veículo está em viagem da frota. Registre o retorno em Utilizações da frota.";
    private const string OpenAccessMessage =
        "O veículo tem um acesso aberto no campus. Registre a saída em Acessos em aberto antes da viagem.";
    private const string OpenUsageMessage = "O veículo já possui um uso institucional aberto.";
    private const string DriverMessage =
        "O motorista já está em uma viagem aberta. Registre o retorno antes de uma nova saída.";

    private static CancellationToken Ct => TestContext.Current.CancellationToken;

    [Fact]
    public async Task GeneralEntryIsRefusedDuringFleetUsageAndAllowedAfterReturn()
    {
        using var client = factory.CreateClient();
        var userId = await LoginAsync(client, ProfileNames.Doorman);
        var fleet = await CreateFleetAsync(userId);
        var departure = await PostDepartureAsync(client, fleet.VehicleId, fleet.DriverId);
        Assert.Equal(HttpStatusCode.Created, departure.StatusCode);
        var usage = (await departure.Content.ReadFromJsonAsync<IdResponse>(Ct))!;

        var refused = await PostEntryAsync(client, fleet.Plate);

        await AssertConflictAsync(refused, "accessRecord", FleetUsageMessage, "vehicle_in_fleet_trip");
        Assert.Equal((1, 0), await CountOpenAsync(fleet.VehicleId));

        var returned = await client.PostAsJsonAsync(
            $"/institutional-vehicle-usages/{usage.Id}/returns", new { returnMileage = 1010 }, Ct);
        Assert.Equal(HttpStatusCode.OK, returned.StatusCode);
        Assert.Equal(HttpStatusCode.Created, (await PostEntryAsync(client, fleet.Plate)).StatusCode);
        Assert.Equal((0, 1), await CountOpenAsync(fleet.VehicleId));
    }

    [Fact]
    public async Task FleetDepartureIsRefusedDuringOpenAccessAndAllowedAfterExit()
    {
        using var client = factory.CreateClient();
        var userId = await LoginAsync(client, ProfileNames.SecurityGuard);
        var fleet = await CreateFleetAsync(userId);
        var entry = await PostEntryAsync(client, fleet.Plate);
        Assert.Equal(HttpStatusCode.Created, entry.StatusCode);
        var access = (await entry.Content.ReadFromJsonAsync<IdResponse>(Ct))!;

        var refused = await PostDepartureAsync(client, fleet.VehicleId, fleet.DriverId);

        await AssertConflictAsync(refused, "vehicle", OpenAccessMessage, "vehicle_has_open_access");
        Assert.Equal((0, 1), await CountOpenAsync(fleet.VehicleId));

        Assert.Equal(
            HttpStatusCode.OK,
            (await client.PostAsync($"/access-records/{access.Id}/exit", null, Ct)).StatusCode);
        Assert.Equal(
            HttpStatusCode.Created,
            (await PostDepartureAsync(client, fleet.VehicleId, fleet.DriverId)).StatusCode);
        Assert.Equal((1, 0), await CountOpenAsync(fleet.VehicleId));
    }

    [Fact]
    public async Task DepartureConflictPrecedenceIsUsageThenOpenAccessThenDriver()
    {
        using var client = factory.CreateClient();
        var userId = await LoginAsync(client, ProfileNames.Doorman);
        var busy = await CreateFleetAsync(userId);
        var onCampus = await CreateFleetAsync(userId);
        var idle = await CreateFleetAsync(userId);
        var contradictory = await CreateFleetAsync(userId);
        Assert.Equal(
            HttpStatusCode.Created,
            (await PostDepartureAsync(client, busy.VehicleId, busy.DriverId)).StatusCode);
        Assert.Equal(HttpStatusCode.Created, (await PostEntryAsync(client, onCampus.Plate)).StatusCode);
        using (var scope = factory.Services.CreateScope())
        {
            // Records written before this rule can still contradict each other.
            var db = Db(scope);
            db.Add(NewUsage(contradictory, userId, DateTime.UtcNow));
            db.Add(await NewAccessAsync(db, contradictory, userId));
            await db.SaveChangesAsync(Ct);
        }

        await AssertConflictAsync(
            await PostDepartureAsync(client, contradictory.VehicleId, busy.DriverId),
            "vehicle", OpenUsageMessage, "vehicle_in_fleet_trip");
        await AssertConflictAsync(
            await PostDepartureAsync(client, onCampus.VehicleId, busy.DriverId), "vehicle", OpenAccessMessage, "vehicle_has_open_access");
        await AssertConflictAsync(
            await PostDepartureAsync(client, idle.VehicleId, busy.DriverId), "driverId", DriverMessage, "driver_in_fleet_trip");
    }

    // The competing record is uncommitted while the request starts. The request must wait on
    // the vehicle row and then see that record; no unique index covers this rule.
    [Theory]
    [InlineData("entry")]
    [InlineData("departure")]
    [InlineData("paper")]
    public async Task OperationWaitsForCompetingOneAndSeesItsRecord(string operation)
    {
        using var client = factory.CreateClient();
        var userId = await LoginAsync(client, ProfileNames.Doorman);
        var fleet = await CreateFleetAsync(userId);
        var now = Now();
        var incident = await CreateIncidentAsync(userId, now);
        using var scope = factory.Services.CreateScope();
        var db = Db(scope);
        await using var transaction = await db.Database.BeginTransactionAsync(Ct);
        await db.Database.ExecuteSqlAsync(
            $"SELECT 1 FROM dbo.veiculos WHERE id = {fleet.VehicleId} FOR NO KEY UPDATE", Ct);
        db.Add(operation == "departure"
            ? await NewAccessAsync(db, fleet, userId)
            : NewUsage(fleet, userId, now.AddHours(-1)));
        await db.SaveChangesAsync(Ct);

        var request = operation switch
        {
            "entry" => PostEntryAsync(client, fleet.Plate),
            "departure" => PostDepartureAsync(client, fleet.VehicleId, fleet.DriverId),
            _ => PostPaperAsync(client, incident, fleet.Plate, now.AddMinutes(-120), null)
        };
        using var timeout = CancellationTokenSource.CreateLinkedTokenSource(Ct);
        timeout.CancelAfter(TimeSpan.FromSeconds(30));
        while (!await db.Database
            .SqlQuery<bool>($"SELECT EXISTS (SELECT 1 FROM pg_locks WHERE NOT granted AND pg_backend_pid() = ANY (pg_blocking_pids(pid))) AS \"Value\"")
            .SingleAsync(timeout.Token))
        {
            Assert.False(request.IsCompleted, "The request must wait for the competing operation.");
            await Task.Delay(20, timeout.Token);
        }

        await transaction.CommitAsync(Ct);
        var response = await request;

        if (operation == "paper")
        {
            await AssertPaperRefusedAsync(response, fleet, "paper_exit_not_recorded");
            Assert.Equal((1, 0), await CountOpenAsync(fleet.VehicleId));
        }
        else if (operation == "entry")
        {
            await AssertConflictAsync(response, "accessRecord", FleetUsageMessage, "vehicle_in_fleet_trip");
            Assert.Equal((1, 0), await CountOpenAsync(fleet.VehicleId));
        }
        else
        {
            await AssertConflictAsync(response, "vehicle", OpenAccessMessage, "vehicle_has_open_access");
            Assert.Equal((0, 1), await CountOpenAsync(fleet.VehicleId));
        }
    }

    [Fact]
    public async Task ConcurrentOperationsLeaveOneOpenRecordPerVehicleWithoutDeadlock()
    {
        using var client = factory.CreateClient();
        var userId = await LoginAsync(client, ProfileNames.Doorman);
        using var manager = factory.CreateClient();
        await LoginAsync(manager, ProfileNames.TransportationDepartment);
        var fleet = new[] { await CreateFleetAsync(userId), await CreateFleetAsync(userId) };
        var eventId = await CreateEventAsync(userId);

        for (var round = 0; round < 6; round++)
        {
            var first = fleet[round % 2];
            var second = fleet[(round + 1) % 2];
            var update = manager.PutAsJsonAsync(
                $"/institutional-vehicles/{first.VehicleId}",
                new { plate = first.Plate, identification = first.Identification, color = $"Cor {round}" },
                Ct);
            var competing = new[]
            {
                (Vehicle: first, Request: PostEntryAsync(client, first.Plate, eventId)),
                (Vehicle: second, Request: PostDepartureAsync(client, second.VehicleId, second.DriverId)),
                (Vehicle: second, Request: PostEntryAsync(client, second.Plate, eventId)),
                (Vehicle: first, Request: PostDepartureAsync(client, first.VehicleId, first.DriverId))
            };
            await Task.WhenAll(competing.Select(item => item.Request));

            Assert.Equal(HttpStatusCode.OK, (await update).StatusCode);
            foreach (var vehicle in fleet)
            {
                var statuses = competing
                    .Where(item => item.Vehicle == vehicle)
                    .Select(item => item.Request.Result.StatusCode)
                    .Order()
                    .ToArray();
                Assert.Equal([HttpStatusCode.Created, HttpStatusCode.Conflict], statuses);
                var (usages, accesses) = await CountOpenAsync(vehicle.VehicleId);
                Assert.Equal(1, usages + accesses);
                await CloseOpenRecordAsync(vehicle.VehicleId, userId);
            }
        }
    }

    // Minutes relative to now. The paper line starts at -120 and, when closed, ends at -90.
    [Theory]
    [InlineData(true, -60, null, false)] // Trip still open, but it started after the paper exit.
    [InlineData(true, -90, null, false)] // Trip starts exactly at the paper exit.
    [InlineData(true, -150, -120, false)] // Trip ends exactly at the paper entry.
    [InlineData(true, -110, -100, true)] // Completed trip inside the paper stay.
    [InlineData(true, -100, null, true)]
    [InlineData(true, -150, -110, true)]
    [InlineData(false, -150, -125, false)]
    [InlineData(false, -150, -110, true)]
    [InlineData(false, -120, null, true)] // The trip was already in progress at the paper entry.
    public async Task PaperImportComparesObservedStayWithFleetUsage(
        bool closed,
        int departureMinutes,
        int? returnMinutes,
        bool overlaps)
    {
        using var client = factory.CreateClient();
        var userId = await LoginAsync(client, ProfileNames.Doorman);
        var fleet = await CreateFleetAsync(userId);
        var now = Now();
        var incident = await CreateIncidentAsync(userId, now);
        using (var scope = factory.Services.CreateScope())
        {
            var db = Db(scope);
            var usage = NewUsage(fleet, userId, now.AddMinutes(departureMinutes));
            if (returnMinutes is { } minutes)
            {
                usage.RegistrarRetorno(now.AddMinutes(minutes), 1010, userId);
            }

            db.Add(usage);
            await db.SaveChangesAsync(Ct);
        }

        var response = await PostPaperAsync(
            client,
            incident,
            fleet.Plate,
            now.AddMinutes(-120),
            closed ? now.AddMinutes(-90) : null);

        if (overlaps)
        {
            await AssertPaperRefusedAsync(response, fleet, "paper_fleet_usage_overlap");
        }
        else
        {
            Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        }
    }

    [Theory]
    [InlineData(-30)]
    [InlineData(null)]
    public async Task PaperLineWithoutExitEndsWhereALaterTripStarts(int? returnMinutes)
    {
        using var client = factory.CreateClient();
        var userId = await LoginAsync(client, ProfileNames.Doorman);
        var fleet = await CreateFleetAsync(userId);
        var now = Now();
        var incident = await CreateIncidentAsync(userId, now);
        using var scope = factory.Services.CreateScope();
        var db = Db(scope);
        var usage = NewUsage(fleet, userId, now.AddMinutes(-60));
        if (returnMinutes is { } minutes)
            usage.RegistrarRetorno(now.AddMinutes(minutes), 1010, userId);
        db.Add(usage);
        await db.SaveChangesAsync(Ct);

        await AssertPaperRefusedAsync(
            await PostPaperAsync(client, incident, fleet.Plate, now.AddMinutes(-120), null),
            fleet, "paper_exit_not_recorded");
        var response = await PostPaperAsync(
            client, incident, fleet.Plate, now.AddMinutes(-120), null, exitNotRecorded: true);

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        var access = await db.RegistrosAcesso.AsNoTracking().SingleAsync(item => item.VeiculoId == fleet.VehicleId, Ct);
        Assert.Equal(StatusRegistroAcesso.Encerrado, access.Status);
        Assert.Null(access.DataHoraSaida);
        Assert.Equal(now.AddMinutes(-60), access.DataHoraRegularizacao);
        Assert.Equal((returnMinutes is null ? 1 : 0, 0), await CountOpenAsync(fleet.VehicleId));
    }

    private async Task AssertPaperRefusedAsync(HttpResponseMessage response, Fleet fleet, string code)
    {
        Assert.Equal(HttpStatusCode.Conflict, response.StatusCode);
        var body = await response.Content.ReadAsStringAsync(Ct);
        Assert.Contains($"\"{code}\"", body, StringComparison.Ordinal);
        Assert.DoesNotContain(fleet.Plate, body, StringComparison.OrdinalIgnoreCase);
        using var scope = factory.Services.CreateScope();
        Assert.False(await Db(scope).RegistrosAcesso.AnyAsync(item => item.VeiculoId == fleet.VehicleId, Ct));
    }

    private static async Task AssertConflictAsync(
        HttpResponseMessage response, string key, string message, string code)
    {
        await ConflictAssert.HasCodeAsync(response, code);
        var body = (await response.Content.ReadFromJsonAsync<ConflictResponse>(Ct))!;
        var error = Assert.Single(body.Errors);
        Assert.Equal(key, error.Key);
        Assert.Equal(message, Assert.Single(error.Value));
    }

    private static Task<HttpResponseMessage> PostEntryAsync(
        HttpClient client,
        string plate,
        int? eventAuthorizationId = null) =>
        client.PostAsJsonAsync(
            "/access-records/entries",
            new
            {
                driverName = "Condutor fictício",
                plate,
                objective = "Atividade fictícia",
                categoryName = AccessCategoryNames.Visitor,
                eventAuthorizationId
            },
            Ct);

    private static Task<HttpResponseMessage> PostDepartureAsync(HttpClient client, int vehicleId, int driverId) =>
        client.PostAsJsonAsync(
            "/institutional-vehicle-usages/departures",
            new { vehicleId, driverId, departureMileage = 1000, itinerary = "Itinerário fictício" },
            Ct);

    private static Task<HttpResponseMessage> PostPaperAsync(
        HttpClient client,
        Guid incident,
        string plate,
        DateTime observedEntry,
        DateTime? observedExit,
        bool exitNotRecorded = false) =>
        client.PostAsJsonAsync(
            "/paper-reconciliation/imports",
            new PaperImportRequest(
                Guid.NewGuid(),
                incident,
                1,
                "Autor da folha fictícia",
                observedEntry.ToString("O"),
                observedExit?.ToString("O"),
                "Transcrição da folha fictícia após indisponibilidade.",
                new RegisterVehicleEntryCommand(
                    "Condutor fictício", plate, "Atividade fictícia", AccessCategoryNames.Visitor),
                exitNotRecorded),
            Ct);

    private static UsoVeiculoInstitucional NewUsage(Fleet fleet, int userId, DateTime departure) =>
        new(fleet.VehicleId, fleet.DriverId, departure, 1000, "Itinerário fictício", userId);

    private static async Task<RegistroAcesso> NewAccessAsync(
        ControleAcessoVeiculosDbContext db,
        Fleet fleet,
        int userId)
    {
        var category = new CategoriaAcesso($"Categoria fictícia {Guid.NewGuid():N}");
        db.Add(category);
        await db.SaveChangesAsync(Ct);
        return new RegistroAcesso(
            fleet.VehicleId, fleet.DriverId, category.Id, DateTime.UtcNow, "Atividade fictícia", userId);
    }

    private async Task<(int Usages, int Accesses)> CountOpenAsync(int vehicleId)
    {
        using var scope = factory.Services.CreateScope();
        var db = Db(scope);
        return (
            await db.UsosVeiculosInstitucionais.CountAsync(
                item => item.VeiculoId == vehicleId && item.Status != StatusUsoVeiculoInstitucional.Concluido, Ct),
            await db.RegistrosAcesso.CountAsync(
                item => item.VeiculoId == vehicleId && item.Status == StatusRegistroAcesso.Aberto, Ct));
    }

    private async Task CloseOpenRecordAsync(int vehicleId, int userId)
    {
        using var scope = factory.Services.CreateScope();
        var db = Db(scope);
        var usage = await db.UsosVeiculosInstitucionais.SingleOrDefaultAsync(
            item => item.VeiculoId == vehicleId && item.Status != StatusUsoVeiculoInstitucional.Concluido, Ct);
        usage?.RegistrarRetorno(DateTime.UtcNow, 1010, userId);
        var access = await db.RegistrosAcesso.SingleOrDefaultAsync(
            item => item.VeiculoId == vehicleId && item.Status == StatusRegistroAcesso.Aberto, Ct);
        access?.RegistrarSaida(DateTime.UtcNow, userId);
        await db.SaveChangesAsync(Ct);
    }

    private async Task<Fleet> CreateFleetAsync(int userId)
    {
        using var scope = factory.Services.CreateScope();
        var db = Db(scope);
        var suffix = Guid.NewGuid().ToString("N");
        var vehicle = new Veiculo(TestPlate.From(suffix), "Van", $"FROTA-{suffix[..8].ToUpperInvariant()}", true);
        var driver = new Pessoa($"Motorista fictício {suffix}");
        db.AddRange(vehicle, driver);
        await db.SaveChangesAsync(Ct);
        db.Add(new MotoristaInstitucional(driver.Id, userId, DateTime.UtcNow));
        await db.SaveChangesAsync(Ct);
        return new(vehicle.Id, driver.Id, vehicle.Placa!, vehicle.IdentificacaoVeiculo!);
    }

    private async Task<int> CreateEventAsync(int userId)
    {
        using var scope = factory.Services.CreateScope();
        var db = Db(scope);
        var now = DateTime.UtcNow;
        var authorization = new EventoAcesso(
            "Evento fictício", "Responsável fictício", null, now.AddHours(-1), now.AddHours(1),
            "Área fictícia", false, LocalEstacionamentoEvento.Interno, null, userId, now);
        db.Add(authorization);
        await db.SaveChangesAsync(Ct);
        db.Add(new AutorizacaoVeiculoEvento(authorization.Id, "VAN", 100));
        await db.SaveChangesAsync(Ct);
        return authorization.Id;
    }

    private async Task<Guid> CreateIncidentAsync(int userId, DateTime now)
    {
        using var scope = factory.Services.CreateScope();
        var db = Db(scope);
        var incident = new IncidenteContingencia(
            Guid.NewGuid(), "Folha fictícia", now.AddHours(-3), now.AddHours(-1), userId, now);
        db.Add(incident);
        await db.SaveChangesAsync(Ct);
        return incident.ChaveIncidente;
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

    // Whole seconds avoid precision differences between .NET and PostgreSQL at the boundaries.
    private static DateTime Now()
    {
        var now = DateTime.UtcNow;
        return now.AddTicks(-(now.Ticks % TimeSpan.TicksPerSecond));
    }

    private static ControleAcessoVeiculosDbContext Db(IServiceScope scope) =>
        scope.ServiceProvider.GetRequiredService<ControleAcessoVeiculosDbContext>();

    private sealed record Fleet(int VehicleId, int DriverId, string Plate, string Identification);

    private sealed record IdResponse(int Id);

    private sealed record TokenResponse(string AccessToken);

    private sealed record ConflictResponse(Dictionary<string, string[]> Errors);
}
