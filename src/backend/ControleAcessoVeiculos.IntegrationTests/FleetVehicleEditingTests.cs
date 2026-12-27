using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using ControleAcessoVeiculos.Application.Authorization;
using ControleAcessoVeiculos.Domain.Entities;
using ControleAcessoVeiculos.Infrastructure.Data;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;

namespace ControleAcessoVeiculos.IntegrationTests;

[Collection(IntegrationTestCollection.Name)]
public sealed class FleetVehicleEditingTests(ApiFactory factory)
{
    private const string Path = "/institutional-vehicles";

    private static CancellationToken Ct => TestContext.Current.CancellationToken;

    [Fact]
    public async Task OutdatedEditionIsRefusedAndKeepsTheVehicle()
    {
        using var session = await TestSession.SignInAsync(factory, ProfileNames.TransportationDepartment);
        using var created = await session.Client.PostAsJsonAsync(Path, Payload(NewIdentification(), "Branco"), Ct);
        Assert.Equal(HttpStatusCode.Created, created.StatusCode);
        var vehicle = await ReadAsync(created);
        Assert.Null(vehicle.Updated);
        var listed = await FindAsync(session, vehicle.Id);

        // The version of a vehicle that was never edited is its creation, from any response.
        var first = await PutAsync(session, vehicle, "Azul", vehicle.Created);
        Assert.Equal(HttpStatusCode.OK, first.StatusCode);
        var updated = await ReadAsync(first);
        await AssertOutdatedAsync(await PutAsync(session, vehicle, "Verde", vehicle.Created));
        await AssertOutdatedAsync(await PutAsync(session, vehicle, "Verde", listed.Created));

        var current = await FindAsync(session, vehicle.Id);
        Assert.Equal(("Azul", updated.Updated), (current.Color, current.Updated));
        Assert.Equal(1, await EditionsAsync(vehicle.Id));

        Assert.Equal(HttpStatusCode.OK, (await PutAsync(session, vehicle, "Preto", current.Updated!)).StatusCode);
        await AssertOutdatedAsync(await PutAsync(session, vehicle, "Verde", updated.Updated!));
        Assert.Equal("Preto", (await FindAsync(session, vehicle.Id)).Color);
    }

    [Fact]
    public async Task ClientThatDoesNotSendTheVersionKeepsWorking()
    {
        using var session = await TestSession.SignInAsync(factory, ProfileNames.TransportationDepartment);
        var vehicle = await ReadAsync(await session.Client.PostAsJsonAsync(Path, Payload(NewIdentification(), "Branco"), Ct));

        Assert.Equal(HttpStatusCode.OK, (await PutAsync(session, vehicle, "Azul", null)).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await PutAsync(session, vehicle, "Verde", null)).StatusCode);
        Assert.Equal("Verde", (await FindAsync(session, vehicle.Id)).Color);
    }

    [Fact]
    public async Task SimultaneousEditionsKeepOnlyOne()
    {
        using var first = await TestSession.SignInAsync(factory, ProfileNames.TransportationDepartment);
        using var second = await TestSession.SignInAsync(factory, ProfileNames.TransportationDepartment);
        for (var attempt = 0; attempt < 8; attempt++)
        {
            var vehicle = await ReadAsync(await first.Client.PostAsJsonAsync(Path, Payload(NewIdentification(), "Branco"), Ct));
            var responses = await Task.WhenAll(
                PutAsync(first, vehicle, "Azul", vehicle.Created), PutAsync(second, vehicle, "Verde", vehicle.Created));

            var winner = Assert.Single(responses, response => response.StatusCode == HttpStatusCode.OK);
            await AssertOutdatedAsync(Assert.Single(responses, response => response.StatusCode != HttpStatusCode.OK));
            Assert.Equal((await ReadAsync(winner)).Color, (await FindAsync(first, vehicle.Id)).Color);
            Assert.Equal(1, await EditionsAsync(vehicle.Id));
        }
    }

    [Fact]
    public async Task DeactivationAlsoChangesTheVersion()
    {
        using var session = await TestSession.SignInAsync(factory, ProfileNames.TransportationDepartment);
        var vehicle = await ReadAsync(await session.Client.PostAsJsonAsync(Path, Payload(NewIdentification(), "Branco"), Ct));
        (await session.Client.DeleteAsync($"{Path}/{vehicle.Id}", Ct)).EnsureSuccessStatusCode();

        await AssertOutdatedAsync(await PutAsync(session, vehicle, "Azul", vehicle.Created));
        Assert.NotNull((await FindAsync(session, vehicle.Id, "/inactive")).Updated);
    }

    [Fact]
    public async Task PlateOfAGatehouseVehicleIsRefusedWithoutBlamingTheFleet()
    {
        var plate = TestPlate.From(Guid.NewGuid().ToString("N"));
        using var gatehouse = await TestSession.SignInAsync(factory, ProfileNames.Doorman);
        (await gatehouse.Client.PostAsJsonAsync("/access-records/entries", new
        {
            driverName = "Condutor Fictício",
            plate,
            objective = "Entrega fictícia",
            categoryName = "Visitante",
        }, Ct)).EnsureSuccessStatusCode();
        using var session = await TestSession.SignInAsync(factory, ProfileNames.TransportationDepartment);
        var vehicle = await ReadAsync(await session.Client.PostAsJsonAsync(Path, Payload(NewIdentification(), "Branco"), Ct));

        var refused = await session.Client.PutAsJsonAsync($"{Path}/{vehicle.Id}",
            new { identification = vehicle.Identification, plate, color = "Branco" }, Ct);

        await ConflictAssert.HasCodeAsync(refused, "vehicle_identity_already_exists");
    }

    private static string NewIdentification() => $"QA-{Guid.NewGuid():N}".ToUpperInvariant();

    private static Dictionary<string, object?> Payload(string identification, string color) =>
        new() { ["identification"] = identification, ["color"] = color };

    private static Task<HttpResponseMessage> PutAsync(TestSession session, Vehicle vehicle, string color, string? version)
    {
        var payload = Payload(vehicle.Identification, color);
        if (version is not null) payload["expectedVersionUtc"] = version;
        return session.Client.PutAsJsonAsync($"{Path}/{vehicle.Id}", payload, Ct);
    }

    private static async Task AssertOutdatedAsync(HttpResponseMessage response)
    {
        await ConflictAssert.HasCodeAsync(response, "institutional_vehicle_version_changed");
        using var body = JsonDocument.Parse(await response.Content.ReadAsStringAsync(Ct));
        var error = Assert.Single(body.RootElement.GetProperty("errors").EnumerateObject());
        Assert.Equal("version", error.Name);
        Assert.Equal("Outra pessoa alterou este veículo. Recarregue para ver a versão atual antes de salvar.",
            error.Value[0].GetString());
    }

    // The texts are kept as received, because the version must return exactly as it came.
    private static Vehicle Read(JsonElement item) => new(
        item.GetProperty("id").GetInt32(),
        item.GetProperty("identification").GetString()!,
        item.GetProperty("color").GetString(),
        item.GetProperty("createdAtUtc").GetString()!,
        item.GetProperty("updatedAtUtc").GetString());

    private static async Task<Vehicle> ReadAsync(HttpResponseMessage response)
    {
        using var body = JsonDocument.Parse(await response.Content.ReadAsStringAsync(Ct));
        return Read(body.RootElement);
    }

    private static async Task<Vehicle> FindAsync(TestSession session, int id, string list = "")
    {
        using var body = JsonDocument.Parse(await session.Client.GetStringAsync(Path + list, Ct));
        return Read(Assert.Single(body.RootElement.EnumerateArray(), item => item.GetProperty("id").GetInt32() == id));
    }

    private async Task<int> EditionsAsync(int vehicleId)
    {
        using var scope = factory.Services.CreateScope();
        return await scope.ServiceProvider.GetRequiredService<ControleAcessoVeiculosDbContext>().Auditorias.CountAsync(
            item => item.Entidade == nameof(Veiculo) && item.RegistroId == vehicleId &&
                item.Detalhes == "Institutional vehicle updated.", Ct);
    }

    private sealed record Vehicle(int Id, string Identification, string? Color, string Created, string? Updated);
}
