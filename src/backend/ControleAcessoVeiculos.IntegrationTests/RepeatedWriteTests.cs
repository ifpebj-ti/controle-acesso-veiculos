using System.Net;
using System.Net.Http.Json;
using ControleAcessoVeiculos.Application.AccessRecords;
using ControleAcessoVeiculos.Application.Authorization;
using ControleAcessoVeiculos.Domain.Entities;
using ControleAcessoVeiculos.Infrastructure.Data;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;

namespace ControleAcessoVeiculos.IntegrationTests;

/// <summary>
/// What happens when the same request arrives twice, one after the other or together, because its
/// response was lost. The table in docs/development/conflict-codes.md names these tests.
/// </summary>
[Collection(IntegrationTestCollection.Name)]
public sealed class RepeatedWriteTests(ApiFactory factory)
{
    private static CancellationToken Ct => TestContext.Current.CancellationToken;

    [Theory]
    [InlineData(false)]
    [InlineData(true)]
    public async Task RepeatedEntryIsStoredOnce(bool together)
    {
        using var gate = await TestSession.SignInAsync(factory, ProfileNames.Doorman);
        var (name, plate) = (NewName(), NewPlate());

        var refused = await SendTwiceAsync(gate, "/access-records/entries", Entry(name, plate), together);

        if (!together) await ConflictAssert.HasCodeAsync(refused, "vehicle_has_open_access");
        Assert.Equal(1, await CountAsync(db => db.Pessoas.Where(x => x.Nome == name)));
        Assert.Equal(1, await CountAsync(db => db.Veiculos.Where(x => x.Placa == plate)));
        Assert.Equal(1, await CountAsync(db => db.RegistrosAcesso.Where(x => x.CriadoPorId == gate.UserId)));
    }

    // The open access is what stops the repetition, so it no longer stops after the exit.
    [Fact]
    public async Task EntryRepeatedAfterTheExitIsAnotherStay()
    {
        using var gate = await TestSession.SignInAsync(factory, ProfileNames.Doorman);
        var entry = Entry(NewName(), NewPlate());
        var first = await gate.Client.PostAsJsonAsync("/access-records/entries", entry, Ct);
        first.EnsureSuccessStatusCode();
        var access = await first.Content.ReadFromJsonAsync<StoredRow>(Ct);
        (await gate.Client.PostAsync($"/access-records/{access!.Id}/exit", null, Ct)).EnsureSuccessStatusCode();

        var repeated = await gate.Client.PostAsJsonAsync("/access-records/entries", entry, Ct);

        Assert.Equal(HttpStatusCode.Created, repeated.StatusCode);
        Assert.Equal(2, await CountAsync(db => db.RegistrosAcesso.Where(x => x.CriadoPorId == gate.UserId)));
    }

    [Theory]
    [InlineData(false)]
    [InlineData(true)]
    public async Task RepeatedFleetDepartureIsStoredOnce(bool together)
    {
        using var gate = await TestSession.SignInAsync(factory, ProfileNames.Doorman);
        var (vehicleId, driverId) = await SeedFleetAsync(gate.UserId);

        var refused = await SendTwiceAsync(gate, "/institutional-vehicle-usages/departures",
            new { vehicleId, driverId, departureMileage = 100, itinerary = "Roteiro fictício" }, together);

        await ConflictAssert.HasCodeAsync(refused, "vehicle_in_fleet_trip");
        Assert.Equal(1, await CountAsync(db => db.UsosVeiculosInstitucionais.Where(x => x.VeiculoId == vehicleId)));
    }

    [Theory]
    [InlineData(false)]
    [InlineData(true)]
    public async Task RepeatedEventWithoutKeyIsStoredTwice(bool together)
    {
        using var transport = await TestSession.SignInAsync(factory, ProfileNames.TransportationDepartment);
        var name = NewName();

        await SendBothAsync(transport, "/event-authorizations", Event(name), together);

        Assert.Equal(2, await CountAsync(db => db.EventosAcesso.Where(x => x.Nome == name)));
    }

    // Without a document only the name warning stops the repetition, and a confirmation skips it.
    [Theory]
    [InlineData(false, false, 1)]
    [InlineData(false, true, 1)]
    [InlineData(true, false, 2)]
    [InlineData(true, true, 2)]
    public async Task RepeatedDriverWithoutKeyIsStoredTwiceOnlyWhenConfirmed(
        bool confirmPossibleDuplicate, bool together, int stored)
    {
        using var transport = await TestSession.SignInAsync(factory, ProfileNames.TransportationDepartment);
        var name = NewName();
        var request = new { name, confirmPossibleDuplicate };

        if (stored == 2)
        {
            await SendBothAsync(transport, "/institutional-drivers", request, together);
        }
        else
        {
            await ConflictAssert.HasCodeAsync(
                await SendTwiceAsync(transport, "/institutional-drivers", request, together),
                "institutional_driver_name_matches_active");
        }

        Assert.Equal(stored, await CountAsync(db => db.Pessoas.Where(x => x.Nome == name)));
    }

    [Theory]
    [InlineData(false)]
    [InlineData(true)]
    public async Task RepeatedDriverWithDocumentIsStoredOnceEvenWhenConfirmed(bool together)
    {
        using var transport = await TestSession.SignInAsync(factory, ProfileNames.TransportationDepartment);
        var name = NewName();

        var refused = await SendTwiceAsync(transport, "/institutional-drivers", new
        {
            name,
            documentType = "TESTE",
            documentNumber = Guid.NewGuid().ToString("N")[..20],
            confirmPossibleDuplicate = true
        }, together);

        await ConflictAssert.HasCodeAsync(refused, "institutional_driver_already_active");
        Assert.Equal(1, await CountAsync(db => db.Pessoas.Where(x => x.Nome == name)));
    }

    [Theory]
    [InlineData(false, false, 1)]
    [InlineData(false, true, 1)]
    [InlineData(true, false, 2)]
    [InlineData(true, true, 2)]
    public async Task RepeatedPreRegistrationWithoutKeyIsStoredTwiceOnlyWhenConfirmed(
        bool confirmPossibleDuplicate, bool together, int stored)
    {
        using var transport = await TestSession.SignInAsync(factory, ProfileNames.TransportationDepartment);
        var name = NewName();
        var request = PreRegistration(name, confirmPossibleDuplicate);

        if (stored == 2)
        {
            await SendBothAsync(transport, "/campus-drivers", request, together);
        }
        else
        {
            await SendTwiceAsync(transport, "/campus-drivers", request, together);
        }

        Assert.Equal(stored, await CountAsync(db => db.Pessoas.Where(x => x.Nome == name)));
    }

    [Theory]
    [InlineData(true, false)]
    [InlineData(true, true)]
    [InlineData(false, false)]
    [InlineData(false, true)]
    public async Task RepeatedFleetVehicleIsStoredOnce(bool withPlate, bool together)
    {
        using var transport = await TestSession.SignInAsync(factory, ProfileNames.TransportationDepartment);
        var identification = $"FICT-{Guid.NewGuid():N}"[..20].ToUpperInvariant();

        var refused = await SendTwiceAsync(transport, "/institutional-vehicles", new
        {
            plate = withPlate ? NewPlate() : null,
            identification,
            vehicleType = "Automóvel",
            confirmFleetTransfer = true
        }, together);

        await ConflictAssert.HasCodeAsync(refused, "vehicle_identity_already_exists");
        Assert.Equal(1, await CountAsync(db => db.Veiculos.Where(x => x.IdentificacaoVeiculo == identification)));
    }

    [Theory]
    [InlineData(false)]
    [InlineData(true)]
    public async Task RepeatedAccountIsStoredOnce(bool together)
    {
        using var administrator = await TestSession.SignInAsync(factory, ProfileNames.Administrator);
        await EnsureProfileAsync(ProfileNames.Doorman);
        var name = NewName();

        var refused = await SendTwiceAsync(administrator, "/users", new
        {
            name,
            email = $"repeated-{Guid.NewGuid():N}@example.test",
            profileName = ProfileNames.Doorman
        }, together);

        await ConflictAssert.HasCodeAsync(refused, "account_creation_conflict");
        Assert.Equal(1, await CountAsync(db => db.Pessoas.Where(x => x.Nome == name)));
    }

    /// <summary>One is stored and the other is refused. Returns the refusal.</summary>
    private static async Task<HttpResponseMessage> SendTwiceAsync(
        TestSession session, string path, object request, bool together)
    {
        var responses = await SendAsync(session, path, request, together);
        Assert.Single(responses, response => response.StatusCode == HttpStatusCode.Created);
        return Assert.Single(responses, response => response.StatusCode == HttpStatusCode.Conflict);
    }

    private static async Task SendBothAsync(TestSession session, string path, object request, bool together) =>
        Assert.All(await SendAsync(session, path, request, together),
            response => Assert.Equal(HttpStatusCode.Created, response.StatusCode));

    private static async Task<HttpResponseMessage[]> SendAsync(
        TestSession session, string path, object request, bool together)
    {
        Task<HttpResponseMessage> Send() => session.Client.PostAsJsonAsync(path, request, Ct);
        return together ? await Task.WhenAll(Send(), Send()) : [await Send(), await Send()];
    }

    private async Task<int> CountAsync<T>(Func<ControleAcessoVeiculosDbContext, IQueryable<T>> query)
    {
        using var scope = factory.Services.CreateScope();
        return await query(scope.ServiceProvider.GetRequiredService<ControleAcessoVeiculosDbContext>()).CountAsync(Ct);
    }

    private async Task<(int VehicleId, int DriverId)> SeedFleetAsync(int userId)
    {
        using var scope = factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<ControleAcessoVeiculosDbContext>();
        var vehicle = new Veiculo(NewPlate(), "Automóvel", $"FICT-{Guid.NewGuid():N}"[..20].ToUpperInvariant(), ehInstitucional: true);
        var person = new Pessoa(NewName());
        db.AddRange(vehicle, person);
        await db.SaveChangesAsync(Ct);
        var driver = new MotoristaInstitucional(person.Id, userId, DateTime.UtcNow);
        db.Add(driver);
        await db.SaveChangesAsync(Ct);
        return (vehicle.Id, person.Id);
    }

    private async Task EnsureProfileAsync(string name)
    {
        using var scope = factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<ControleAcessoVeiculosDbContext>();
        if (await db.Perfis.AnyAsync(x => x.Nome == name, Ct)) return;
        db.Perfis.Add(new Perfil(name));
        await db.SaveChangesAsync(Ct);
    }

    private static object Entry(string driverName, string plate) => new
    {
        driverName,
        plate,
        objective = "Visita fictícia",
        categoryName = AccessCategoryNames.Visitor,
        vehicleType = "Automóvel"
    };

    private static object Event(string name) => new
    {
        name,
        responsible = "Responsável fictício",
        responsibleEmail = "organizacao.ficticia@example.test",
        startsAtUtc = DateTimeOffset.UtcNow.AddDays(1),
        endsAtUtc = DateTimeOffset.UtcNow.AddDays(2),
        area = "Área fictícia",
        overnightAllowed = false,
        parkingLocation = "Interno",
        vehicleRules = new[] { new { vehicleType = "Van", quantity = 2 } }
    };

    private static object PreRegistration(string name, bool confirmPossibleDuplicate) => new
    {
        name,
        affiliation = "Federal",
        birthDate = "1990-01-01",
        birthDateConfirmed = true,
        plate = NewPlate(),
        vehicleType = "Automóvel",
        confirmPossibleDuplicate
    };

    private static string NewName() => $"Registro Fictício {Guid.NewGuid():N}";

    private static string NewPlate() => TestPlate.From(Guid.NewGuid().ToString("N"));

    private sealed record StoredRow(int Id);
}
