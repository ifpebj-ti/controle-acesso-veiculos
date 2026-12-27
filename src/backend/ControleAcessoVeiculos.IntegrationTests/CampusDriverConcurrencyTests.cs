using System.Data.Common;
using System.Net;
using System.Net.Http.Json;
using ControleAcessoVeiculos.Application.AccessRecords;
using ControleAcessoVeiculos.Application.Authorization;
using ControleAcessoVeiculos.Application.CampusDrivers;
using ControleAcessoVeiculos.Infrastructure.CampusDrivers;
using ControleAcessoVeiculos.Infrastructure.Data;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Diagnostics;
using Microsoft.Extensions.DependencyInjection;
using Npgsql;

namespace ControleAcessoVeiculos.IntegrationTests;

[Collection(IntegrationTestCollection.Name)]
public sealed class CampusDriverConcurrencyTests(ApiFactory factory)
{
    private static CancellationToken Ct => TestContext.Current.CancellationToken;

    [Fact]
    public async Task UnrelatedRegistrationsAreBothStored()
    {
        using var session = await TestSession.SignInAsync(factory, ProfileNames.TransportationDepartment);
        for (var attempt = 0; attempt < 12; attempt++)
        {
            var (first, second) = (Request(), Request());
            var responses = await Task.WhenAll(RegisterAsync(session, first), RegisterAsync(session, second));

            Assert.All(responses, response => Assert.Equal(HttpStatusCode.Created, response.StatusCode));
            Assert.Equal((1, 1), await CountAsync(first));
            Assert.Equal((1, 1), await CountAsync(second));
        }
    }

    [Fact]
    public async Task EqualRegistrationsKeepOneAndReportTheOther()
    {
        using var session = await TestSession.SignInAsync(factory, ProfileNames.TransportationDepartment);
        for (var attempt = 0; attempt < 12; attempt++)
        {
            var request = Request();
            var responses = await Task.WhenAll(RegisterAsync(session, request), RegisterAsync(session, request));

            Assert.Equal([HttpStatusCode.Created, HttpStatusCode.Conflict],
                responses.Select(response => response.StatusCode).Order());
            Assert.Equal((1, 1), await CountAsync(request));
        }
    }

    [Fact]
    public async Task DifferentPeopleWithTheSameNewPlateShareTheVehicle()
    {
        using var session = await TestSession.SignInAsync(factory, ProfileNames.TransportationDepartment);
        for (var attempt = 0; attempt < 8; attempt++)
        {
            var first = Request();
            var responses = await Task.WhenAll(
                RegisterAsync(session, first), RegisterAsync(session, Request() with { Plate = first.Plate }));

            Assert.All(responses, response => Assert.Equal(HttpStatusCode.Created, response.StatusCode));
            Assert.Equal((1, 1), await CountAsync(first));
        }
    }

    [Fact]
    public async Task AddingVehiclesAtTheSameTimeFollowsTheSameRule()
    {
        using var session = await TestSession.SignInAsync(factory, ProfileNames.TransportationDepartment);
        for (var attempt = 0; attempt < 8; attempt++)
        {
            var first = await ReadAsync(await RegisterAsync(session, Request()));
            var second = await ReadAsync(await RegisterAsync(session, Request()));
            var plate = NewPlate();

            var equal = await Task.WhenAll(AddAsync(session, first.PersonId, plate), AddAsync(session, first.PersonId, plate));
            Assert.Equal([HttpStatusCode.Created, HttpStatusCode.Conflict],
                equal.Select(response => response.StatusCode).Order());

            var unrelated = await Task.WhenAll(
                AddAsync(session, first.PersonId, NewPlate()), AddAsync(session, second.PersonId, NewPlate()));
            Assert.All(unrelated, response => Assert.Equal(HttpStatusCode.Created, response.StatusCode));
        }
    }

    [Fact]
    public async Task RegistrationAndEntryOfTheSamePlateDoNotFail()
    {
        using var session = await TestSession.SignInAsync(factory, ProfileNames.TransportationDepartment);
        using var gate = await TestSession.SignInAsync(factory, ProfileNames.Doorman);
        for (var attempt = 0; attempt < 8; attempt++)
        {
            var request = Request();
            var registration = RegisterAsync(session, request);
            var entry = gate.Client.PostAsJsonAsync("/access-records/entries", new
            {
                driverName = $"Visitante fictício {Guid.NewGuid():N}",
                plate = request.Plate,
                objective = "Visita fictícia",
                categoryName = AccessCategoryNames.Visitor,
                vehicleType = request.VehicleType
            }, Ct);

            Assert.Equal(HttpStatusCode.Created, (await registration).StatusCode);
            Assert.Contains((await entry).StatusCode, new[] { HttpStatusCode.Created, HttpStatusCode.Conflict });
        }
    }

    [Theory]
    [InlineData(PostgresErrorCodes.SerializationFailure, 1, 2, CampusDriverStatus.Success)]
    [InlineData(PostgresErrorCodes.DeadlockDetected, 2, 3, CampusDriverStatus.Success)]
    [InlineData(PostgresErrorCodes.SerializationFailure, int.MaxValue, 3, CampusDriverStatus.Conflict)]
    public async Task AttemptsAreLimited(string sqlState, int failures, int expectedAttempts, CampusDriverStatus expected)
    {
        using var session = await TestSession.SignInAsync(factory, ProfileNames.TransportationDepartment);
        using var scope = factory.Services.CreateScope();
        var concurrency = new FailingCommit(sqlState, failures);
        await using var db = new ControleAcessoVeiculosDbContext(
            new DbContextOptionsBuilder<ControleAcessoVeiculosDbContext>()
                .UseNpgsql(scope.ServiceProvider.GetRequiredService<ControleAcessoVeiculosDbContext>().Database.GetConnectionString())
                .AddInterceptors(concurrency).Options);
        var request = Request();

        var result = await new CampusDriverStore(db).RegisterAsync(
            request, session.UserId, DateTime.UtcNow, DateOnly.FromDateTime(DateTime.UtcNow), Ct);

        Assert.Equal(expected, result.Status);
        Assert.Equal(expectedAttempts, concurrency.Attempts);
        Assert.Equal(expected == CampusDriverStatus.Success ? (1, 1) : (0, 0), await CountAsync(request));
    }

    private static Task<HttpResponseMessage> RegisterAsync(TestSession session, RegisterCampusDriverCommand request) =>
        session.Client.PostAsJsonAsync("/campus-drivers", request, Ct);

    private static Task<HttpResponseMessage> AddAsync(TestSession session, int personId, string plate) =>
        session.Client.PostAsJsonAsync($"/campus-drivers/{personId}/vehicles", new { plate, vehicleType = "Automóvel" }, Ct);

    private static async Task<CampusDriverRecord> ReadAsync(HttpResponseMessage response)
    {
        Assert.Equal(HttpStatusCode.Created, response.StatusCode);
        return (await response.Content.ReadFromJsonAsync<CampusDriverRecord>(Ct))!;
    }

    private async Task<(int People, int Vehicles)> CountAsync(RegisterCampusDriverCommand request)
    {
        using var scope = factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<ControleAcessoVeiculosDbContext>();
        return (await db.Pessoas.CountAsync(x => x.Nome == request.Name, Ct),
            await db.Veiculos.CountAsync(x => x.Placa == request.Plate, Ct));
    }

    private static string NewPlate() => TestPlate.From(Guid.NewGuid().ToString("N"));

    private static RegisterCampusDriverCommand Request() => new("Condutor Fictício " + Guid.NewGuid().ToString("N"),
        "Federal", new(1990, 1, 1), true, NewPlate(), "Automóvel");

    // The failure comes with every row written, so a retry must not keep the first attempt.
    private sealed class FailingCommit(string sqlState, int failures) : DbTransactionInterceptor
    {
        public int Attempts { get; private set; }

        public override ValueTask<InterceptionResult> TransactionCommittingAsync(DbTransaction transaction,
            TransactionEventData eventData, InterceptionResult result, CancellationToken cancellationToken = default) =>
            ++Attempts <= failures
                ? throw new InvalidOperationException("Fictitious transient failure.",
                    new PostgresException("fictitious", "ERROR", "ERROR", sqlState))
                : ValueTask.FromResult(result);
    }
}
