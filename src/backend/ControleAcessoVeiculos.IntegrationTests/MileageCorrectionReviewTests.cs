using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json;
using ControleAcessoVeiculos.Application.Authentication;
using ControleAcessoVeiculos.Application.Authorization;
using ControleAcessoVeiculos.Application.InstitutionalVehicles;
using ControleAcessoVeiculos.Application.InstitutionalVehicleUsages;
using ControleAcessoVeiculos.Domain.Entities;
using ControleAcessoVeiculos.Domain.Enums;
using ControleAcessoVeiculos.Infrastructure.Data;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
using Microsoft.Extensions.DependencyInjection;
using Npgsql;

namespace ControleAcessoVeiculos.IntegrationTests;

[Collection(IntegrationTestCollection.Name)]
public sealed class MileageCorrectionReviewTests(ApiFactory factory) : IAsyncLifetime
{
    private const string Password = "Test-only-review-1076-password-123!";
    private const string Reason = "Leitura fictícia conferida no hodômetro.";

    // Old dates keep these trips outside the periods used by other report and history tests.
    private static readonly DateTime DepartureAt = new(2003, 1, 1, 12, 0, 0, DateTimeKind.Utc);

    private readonly List<int> seededVehicleIds = [];

    private static CancellationToken Ct => TestContext.Current.CancellationToken;

    public ValueTask InitializeAsync() => ValueTask.CompletedTask;

    public async ValueTask DisposeAsync()
    {
        using var scope = factory.Services.CreateScope();
        var db = Db(scope);
        var usageIds = await db.UsosVeiculosInstitucionais
            .Where(x => seededVehicleIds.Contains(x.VeiculoId)).Select(x => x.Id).ToArrayAsync(Ct);
        var requestIds = await db.SolicitacoesCorrecaoQuilometragem
            .Where(x => usageIds.Contains(x.UsoVeiculoInstitucionalId)).Select(x => x.Id).ToArrayAsync(Ct);
        await db.Auditorias.Where(x =>
            (x.Entidade == nameof(SolicitacaoCorrecaoQuilometragem) && requestIds.Contains(x.RegistroId)) ||
            (x.Entidade == nameof(UsoVeiculoInstitucional) && usageIds.Contains(x.RegistroId)))
            .ExecuteDeleteAsync(Ct);
        await db.SolicitacoesCorrecaoQuilometragem.Where(x => requestIds.Contains(x.Id)).ExecuteDeleteAsync(Ct);
        await db.UsosVeiculosInstitucionais.Where(x => usageIds.Contains(x.Id)).ExecuteDeleteAsync(Ct);
    }

    [Theory]
    [InlineData(false)]
    [InlineData(true)]
    public async Task ApprovalAppliesTheProposalOnceAndKeepsTheOriginal(bool completed)
    {
        var (actorId, actor) = await ClientAsync(ProfileNames.Doorman);
        using var actorClient = actor;
        var (reviewerId, reviewer) = await ClientAsync(ProfileNames.TransportationDepartment);
        using var reviewerClient = reviewer;
        var trip = await SeedTripAsync(actorId, 12500, completed ? 12580 : null);
        var command = completed ? Command(12500, 12580, 12050, 12085) : Command(12500, null, 12050, null);

        var response = await SubmitAsync(actorClient, trip.UsageId, command);
        Assert.Equal(HttpStatusCode.Created, response.StatusCode);
        Assert.Contains("no-store", response.Headers.CacheControl!.ToString());
        var request = await ReadAsync(response);
        Assert.Equal($"/mileage-correction-requests/{request.Id}", response.Headers.Location!.OriginalString);
        Assert.Equal("Pendente", request.Status);
        Assert.Equal(actorId, request.RequestedByUserId);
        Assert.Equal(trip.Plate, request.Plate);
        Assert.Equal(command.Original, request.Original);
        Assert.Equal(command.Proposed, request.Proposed);
        Assert.Equal(command.Original, request.Current);
        Assert.Equal(command.Original, await MileageAsync(trip.UsageId));

        var repeated = await SubmitAsync(actorClient, trip.UsageId, command);
        Assert.Equal(HttpStatusCode.OK, repeated.StatusCode);
        Assert.Equal(request.Id, (await ReadAsync(repeated)).Id);
        Assert.Equal(request.Id, (await actorClient.GetFromJsonAsync<MileageCorrectionRecord>(
            $"/mileage-correction-requests/by-key/{command.RequestKey}", Ct))!.Id);

        var approved = await ReadAsync(await DecideAsync(reviewerClient, request.Id, "Approve"));
        Assert.Equal("Aprovada", approved.Status);
        Assert.Equal(reviewerId, approved.DecidedByUserId);
        Assert.Equal(Reason, approved.DecisionReason);
        Assert.Equal(command.Original, approved.Original);
        Assert.Equal(command.Proposed, approved.Current);
        Assert.Equal(command.Proposed, await MileageAsync(trip.UsageId));

        Assert.Equal(HttpStatusCode.OK, (await DecideAsync(reviewerClient, request.Id, "Approve")).StatusCode);
        await AssertConflictAsync(await DecideAsync(reviewerClient, request.Id, "Reject"), "MileageCorrectionAlreadyDecided");

        var (requestAudits, usageAudits) = await AuditsAsync(request.Id, trip.UsageId);
        Assert.Equal(2, requestAudits.Length);
        Assert.All(requestAudits, audit => Assert.DoesNotContain("hod", audit.DadosNovos!, StringComparison.Ordinal));
        var usageAudit = Assert.Single(usageAudits);
        Assert.Equal(reviewerId, usageAudit.UsuarioId);
        using var before = JsonDocument.Parse(usageAudit.DadosAnteriores!);
        using var after = JsonDocument.Parse(usageAudit.DadosNovos!);
        Assert.Equal(12500, before.RootElement.GetProperty("departureMileage").GetInt32());
        Assert.Equal(12050, after.RootElement.GetProperty("departureMileage").GetInt32());
        Assert.Equal(request.Id, after.RootElement.GetProperty("correctionRequestId").GetInt32());
    }

    [Theory]
    [InlineData(false)]
    [InlineData(true)]
    public async Task RejectionAndCancellationKeepTheTripAndTheEvidence(bool cancel)
    {
        var (actorId, actor) = await ClientAsync(ProfileNames.SecurityGuard);
        using var actorClient = actor;
        var (_, reviewer) = await ClientAsync(ProfileNames.TransportationDepartment);
        using var reviewerClient = reviewer;
        var trip = await SeedTripAsync(actorId, 500, 600);
        var command = Command(500, 600, 500, 650);
        var request = await ReadAsync(await SubmitAsync(actorClient, trip.UsageId, command));

        var result = await ReadAsync(cancel
            ? await CancelAsync(actorClient, request.Id)
            : await DecideAsync(reviewerClient, request.Id, "Reject"));

        Assert.Equal(cancel ? "Cancelada" : "Rejeitada", result.Status);
        Assert.Equal(command.Proposed, result.Proposed);
        Assert.Equal(command.Original, await MileageAsync(trip.UsageId));
        Assert.Empty((await AuditsAsync(request.Id, trip.UsageId)).Usage);
        await AssertConflictAsync(await DecideAsync(reviewerClient, request.Id, "Approve"), "MileageCorrectionAlreadyDecided");

        // A closed request must not prevent a new one.
        Assert.Equal(HttpStatusCode.Created,
            (await SubmitAsync(actorClient, trip.UsageId, Command(500, 600, 500, 640))).StatusCode);
    }

    [Theory]
    [InlineData(ProfileNames.Doorman, false)]
    [InlineData(ProfileNames.SecurityGuard, false)]
    [InlineData(ProfileNames.TransportationDepartment, true)]
    public async Task NamesFollowTheVisibilityOfTheQueue(string requesterProfile, bool seesDecider)
    {
        using var requester = await TestSession.SignInAsync(factory, requesterProfile);
        using var reviewer = await TestSession.SignInAsync(factory, ProfileNames.TransportationDepartment);
        using var administrator = await TestSession.SignInAsync(factory, ProfileNames.Administrator);
        var trip = await SeedTripAsync(requester.UserId, 500, null);
        var command = Command(500, null, 50, null);
        var request = await ReadAsync(await SubmitAsync(requester.Client, trip.UsageId, command));

        await CorrectionNames.AssertAsync(requester, "/mileage-correction-requests", request.Id, request.RequestKey, requester.Name, null);
        (await DecideAsync(reviewer.Client, request.Id, "Reject")).EnsureSuccessStatusCode();

        await CorrectionNames.AssertAsync(requester, "/mileage-correction-requests", request.Id, request.RequestKey,
            requester.Name, seesDecider ? reviewer.Name : null);
        await CorrectionNames.AssertAsync(reviewer, "/mileage-correction-requests", request.Id, null, requester.Name, reviewer.Name);
        await CorrectionNames.AssertAsync(administrator, "/mileage-correction-requests", request.Id, null, requester.Name, reviewer.Name);
        // Sending the same request again also returns the record, so it follows the same rule.
        var repeated = await (await SubmitAsync(requester.Client, trip.UsageId, command)).Content.ReadAsStringAsync(Ct);
        Assert.DoesNotContain(reviewer.Name, repeated, StringComparison.Ordinal);
    }

    [Theory]
    [InlineData(ProfileNames.Doorman, false)]
    [InlineData(ProfileNames.SecurityGuard, false)]
    [InlineData(ProfileNames.TransportationDepartment, true)]
    public async Task OperationalProfilesCanRequestButOnlyReviewersSeeAndDecideOtherRequests(string role, bool canReview)
    {
        var (ownerId, owner) = await ClientAsync(ProfileNames.Doorman);
        using var ownerClient = owner;
        var (_, other) = await ClientAsync(role);
        using var otherClient = other;
        var trip = await SeedTripAsync(ownerId, 500, null);
        var request = await ReadAsync(await SubmitAsync(ownerClient, trip.UsageId, Command(500, null, 50, null)));
        var path = $"/mileage-correction-requests/{request.Id}";

        Assert.Equal(canReview ? HttpStatusCode.OK : HttpStatusCode.NotFound,
            (await otherClient.GetAsync(path, Ct)).StatusCode);
        var page = await otherClient.GetFromJsonAsync<MileageCorrectionPage>(
            "/mileage-correction-requests?status=Pendente&pageSize=100", Ct);
        Assert.Equal(canReview, page!.Items.Any(item => item.Id == request.Id));
        // The key belongs to the requester, even for a reviewer, and only the requester cancels.
        Assert.Equal(HttpStatusCode.NotFound,
            (await otherClient.GetAsync($"/mileage-correction-requests/by-key/{request.RequestKey}", Ct)).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await CancelAsync(otherClient, request.Id)).StatusCode);
        Assert.Equal(new MileageCorrectionValues(500, null), await MileageAsync(trip.UsageId));

        Assert.Equal(canReview ? HttpStatusCode.OK : HttpStatusCode.Forbidden,
            (await DecideAsync(otherClient, request.Id, "Reject")).StatusCode);

        var ownTrip = await SeedTripAsync(ownerId, 700, null);
        var own = await ReadAsync(await SubmitAsync(otherClient, ownTrip.UsageId, Command(700, null, 70, null)));
        Assert.Equal(HttpStatusCode.Forbidden, (await DecideAsync(otherClient, own.Id, "Approve")).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await DecideAsync(otherClient, own.Id, "Reject")).StatusCode);
        Assert.Equal(new MileageCorrectionValues(700, null), await MileageAsync(ownTrip.UsageId));
        Assert.Equal("Cancelada", (await ReadAsync(await CancelAsync(otherClient, own.Id))).Status);
    }

    // Before #1104 an Administrador could submit, so a pending request of that profile may exist.
    [Fact]
    public async Task AdministratorOnlyReadsAndTransportationResolvesItsOldRequest()
    {
        var (administratorId, administrator) = await ClientAsync(ProfileNames.Administrator);
        using var administratorClient = administrator;
        var (_, reviewer) = await ClientAsync(ProfileNames.TransportationDepartment);
        using var reviewerClient = reviewer;
        var trip = await SeedTripAsync(administratorId, 500, null);
        int requestId;
        using (var scope = factory.Services.CreateScope())
        {
            var db = Db(scope);
            var pending = new SolicitacaoCorrecaoQuilometragem(Guid.NewGuid(), trip.UsageId, administratorId,
                new QuilometragemViagem(500, null), new QuilometragemViagem(50, null), Reason, DateTime.UtcNow);
            db.Add(pending);
            await db.SaveChangesAsync(Ct);
            requestId = pending.Id;
        }

        Assert.Equal(HttpStatusCode.OK,
            (await administratorClient.GetAsync($"/mileage-correction-requests/{requestId}", Ct)).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await CancelAsync(administratorClient, requestId)).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await DecideAsync(administratorClient, requestId, "Reject")).StatusCode);

        Assert.Equal("Rejeitada", (await ReadAsync(await DecideAsync(reviewerClient, requestId, "Reject"))).Status);
        Assert.Equal(HttpStatusCode.Created,
            (await SubmitAsync(reviewerClient, trip.UsageId, Command(500, null, 50, null))).StatusCode);
    }

    [Fact]
    public async Task AnonymousRequestsAreRejected()
    {
        using var client = factory.CreateClient();
        Assert.Equal(HttpStatusCode.Unauthorized, (await SubmitAsync(client, 1, Command(1, null, 2, null))).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await DecideAsync(client, 1, "Approve")).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await CancelAsync(client, 1)).StatusCode);
        foreach (var path in new[] { "", "/1", $"/by-key/{Guid.NewGuid()}" })
            Assert.Equal(HttpStatusCode.Unauthorized,
                (await client.GetAsync($"/mileage-correction-requests{path}", Ct)).StatusCode);
    }

    [Fact]
    public async Task InvalidInputUnknownTripsAndDivergentRequestsAreRejected()
    {
        var (actorId, actor) = await ClientAsync(ProfileNames.Doorman);
        using var client = actor;
        var trip = await SeedTripAsync(actorId, 500, null);
        var otherTrip = await SeedTripAsync(actorId, 500, null);
        var command = Command(500, null, 50, null);

        foreach (var invalid in new object[]
        {
            command with { RequestKey = Guid.Empty },
            command with { Justification = "curto" },
            command with { Proposed = null! },
            command with { Proposed = new(-1, null) },
            command with { Proposed = new(50, 60) },
            command with { Proposed = command.Original },
            new { requestKey = Guid.NewGuid(), original = new { departureMileage = 500 }, proposed = new { }, justification = Reason }
        })
        {
            Assert.Equal(HttpStatusCode.BadRequest, (await client.PostAsJsonAsync(Path(trip.UsageId), invalid, Ct)).StatusCode);
        }

        foreach (var query in new[] { "page=0", "pageSize=101", "page=2147483647", "status=Unknown", "status=1" })
            Assert.Equal(HttpStatusCode.BadRequest,
                (await client.GetAsync($"/mileage-correction-requests?{query}", Ct)).StatusCode);

        Assert.Equal(HttpStatusCode.NotFound, (await SubmitAsync(client, int.MaxValue, command)).StatusCode);
        await AssertConflictAsync(await SubmitAsync(client, trip.UsageId, Command(499, null, 50, null)), "MileageCorrectionBaseChanged");
        (await SubmitAsync(client, trip.UsageId, command)).EnsureSuccessStatusCode();
        await AssertConflictAsync(await SubmitAsync(client, trip.UsageId,
            command with { Proposed = new(51, null) }), "MileageCorrectionRequestKeyReused");
        await AssertConflictAsync(await SubmitAsync(client, otherTrip.UsageId, command), "MileageCorrectionRequestKeyReused");
        await AssertConflictAsync(await SubmitAsync(client, trip.UsageId,
            command with { RequestKey = Guid.NewGuid() }), "MileageCorrectionAlreadyPending");
    }

    [Fact]
    public async Task ReasonLimitsMatchTheDatabaseForEmojiAndNul()
    {
        var (actorId, actor) = await ClientAsync(ProfileNames.Doorman);
        using var actorClient = actor;
        var (_, reviewer) = await ClientAsync(ProfileNames.TransportationDepartment);
        using var reviewerClient = reviewer;
        static string Emoji(int count) => string.Concat(Enumerable.Repeat("🚐", count));

        foreach (var length in new[] { 10, 500 })
        {
            var trip = await SeedTripAsync(actorId, 500, null);
            var command = Command(500, null, 50, null);
            foreach (var invalid in new[] { Emoji(9), Emoji(501), "Motivo com \0 caractere nulo." })
                await AssertInvalidReasonAsync(await SubmitAsync(
                    actorClient, trip.UsageId, command with { Justification = invalid }));

            var request = await ReadAsync(await SubmitAsync(
                actorClient, trip.UsageId, command with { Justification = Emoji(length) }));
            Assert.Equal(Emoji(length), request.Justification);

            foreach (var invalid in new[] { Emoji(9), Emoji(501), "Motivo com \0 caractere nulo." })
            {
                await AssertInvalidReasonAsync(await reviewerClient.PostAsJsonAsync(
                    $"/mileage-correction-requests/{request.Id}/decision",
                    new { decision = "Approve", justification = invalid }, Ct));
                await AssertInvalidReasonAsync(await actorClient.PostAsJsonAsync(
                    $"/mileage-correction-requests/{request.Id}/cancellation", new { justification = invalid }, Ct));
            }

            var decided = await ReadAsync(await reviewerClient.PostAsJsonAsync(
                $"/mileage-correction-requests/{request.Id}/decision",
                new { decision = "Approve", justification = Emoji(length) }, Ct));
            Assert.Equal(Emoji(length), decided.DecisionReason);
        }
    }

    [Theory]
    [InlineData("same-request", HttpStatusCode.OK)]
    [InlineData("other-key", HttpStatusCode.Conflict)]
    [InlineData("other-trip", HttpStatusCode.Conflict)]
    public async Task ConcurrentSubmissionsCreateASingleRequest(string scenario, HttpStatusCode loser)
    {
        var (actorId, actor) = await ClientAsync(ProfileNames.Doorman);
        using var client = actor;
        var trip = await SeedTripAsync(actorId, 500, null);
        var secondTrip = scenario == "other-trip" ? await SeedTripAsync(actorId, 500, null) : trip;
        var first = Command(500, null, 50, null);
        var second = scenario == "other-key" ? first with { RequestKey = Guid.NewGuid() } : first;

        var results = await Task.WhenAll(
            SubmitAsync(client, trip.UsageId, first), SubmitAsync(client, secondTrip.UsageId, second));

        Assert.Single(results, response => response.StatusCode == HttpStatusCode.Created);
        Assert.Single(results, response => response.StatusCode == loser);
        using var scope = factory.Services.CreateScope();
        Assert.Equal(1, await Db(scope).SolicitacoesCorrecaoQuilometragem.CountAsync(x => x.SolicitadoPorId == actorId, Ct));
    }

    [Fact]
    public async Task ConcurrentReviewersCannotOverwriteTheWinningDecision()
    {
        var (actorId, actor) = await ClientAsync(ProfileNames.Doorman);
        using var actorClient = actor;
        var (_, first) = await ClientAsync(ProfileNames.TransportationDepartment);
        using var firstClient = first;
        var (_, second) = await ClientAsync(ProfileNames.TransportationDepartment);
        using var secondClient = second;
        var trip = await SeedTripAsync(actorId, 500, null);
        var request = await ReadAsync(await SubmitAsync(actorClient, trip.UsageId, Command(500, null, 50, null)));

        var results = await Task.WhenAll(
            DecideAsync(firstClient, request.Id, "Approve"), DecideAsync(secondClient, request.Id, "Reject"));

        Assert.Single(results, response => response.StatusCode == HttpStatusCode.OK);
        Assert.Single(results, response => response.StatusCode == HttpStatusCode.Conflict);
        Assert.Equal(results[0].IsSuccessStatusCode ? 50 : 500, (await MileageAsync(trip.UsageId)).DepartureMileage);
        Assert.Equal(2, (await AuditsAsync(request.Id, trip.UsageId)).Request.Length);
    }

    [Fact]
    public async Task ReturnBelowTheProposedDepartureMakesThePendingRequestStale()
    {
        var (actorId, actor) = await ClientAsync(ProfileNames.Doorman);
        using var actorClient = actor;
        var (_, reviewer) = await ClientAsync(ProfileNames.TransportationDepartment);
        using var reviewerClient = reviewer;
        var trip = await SeedTripAsync(actorId, 500, null);
        var request = await ReadAsync(await SubmitAsync(actorClient, trip.UsageId, Command(500, null, 600, null)));

        Assert.Equal(HttpStatusCode.OK, (await ReturnAsync(actorClient, trip.UsageId, 580)).StatusCode);

        await AssertConflictAsync(await DecideAsync(reviewerClient, request.Id, "Approve"), "MileageCorrectionBaseChanged");
        var pending = await reviewerClient.GetFromJsonAsync<MileageCorrectionRecord>(
            $"/mileage-correction-requests/{request.Id}", Ct);
        Assert.Equal("Pendente", pending!.Status);
        Assert.Equal(new MileageCorrectionValues(500, null), pending.Original);
        Assert.Equal(new MileageCorrectionValues(500, 580), pending.Current);
        Assert.Equal(new MileageCorrectionValues(500, 580), await MileageAsync(trip.UsageId));
        Assert.Single((await AuditsAsync(request.Id, trip.UsageId)).Request);

        (await CancelAsync(actorClient, request.Id)).EnsureSuccessStatusCode();
        var replacement = await ReadAsync(await SubmitAsync(actorClient, trip.UsageId, Command(500, 580, 50, 580)));
        (await DecideAsync(reviewerClient, replacement.Id, "Approve")).EnsureSuccessStatusCode();
        Assert.Equal(new MileageCorrectionValues(50, 580), await MileageAsync(trip.UsageId));
    }

    [Theory]
    [InlineData(12580, true)] // Above the proposed departure.
    [InlineData(12500, true)] // Equal to it.
    [InlineData(125080, false)]
    public async Task DepartureOnlyRequestIsApprovedAfterTheReturnAndKeepsIt(int returnMileage, bool disputed)
    {
        var (actorId, actor) = await ClientAsync(ProfileNames.Doorman);
        using var actorClient = actor;
        var (_, reviewer) = await ClientAsync(ProfileNames.TransportationDepartment);
        using var reviewerClient = reviewer;
        var trip = await SeedTripAsync(actorId, 125000, null);
        var request = await ReadAsync(await SubmitAsync(actorClient, trip.UsageId, Command(125000, null, 12500, null)));
        (await ReturnAsync(actorClient, trip.UsageId, returnMileage, disputed)).EnsureSuccessStatusCode();
        Assert.Equal(HttpStatusCode.Forbidden, (await DecideAsync(actorClient, request.Id, "Approve")).StatusCode);

        var approved = await ReadAsync(await DecideAsync(reviewerClient, request.Id, "Approve"));

        Assert.Equal(new MileageCorrectionValues(125000, null), approved.Original);
        Assert.Equal(new MileageCorrectionValues(12500, returnMileage), approved.Current);
        Assert.Equal(approved.Current, await MileageAsync(trip.UsageId));
        var audit = (await AuditsAsync(request.Id, trip.UsageId)).Usage
            .Single(item => item.Detalhes == "Institutional vehicle mileage corrected.");
        AssertMileage(audit.DadosAnteriores!, 125000, returnMileage);
        AssertMileage(audit.DadosNovos!, 12500, returnMileage);
    }

    [Fact]
    public async Task DisputedReturnBelowTheProposedDepartureStaysUnderReview()
    {
        var (actorId, actor) = await ClientAsync(ProfileNames.Doorman);
        using var actorClient = actor;
        var (_, reviewer) = await ClientAsync(ProfileNames.TransportationDepartment);
        using var reviewerClient = reviewer;
        var trip = await SeedTripAsync(actorId, 125000, null);
        var request = await ReadAsync(await SubmitAsync(actorClient, trip.UsageId, Command(125000, null, 12500, null)));
        (await ReturnAsync(actorClient, trip.UsageId, 12499, true)).EnsureSuccessStatusCode();

        await AssertConflictAsync(await DecideAsync(reviewerClient, request.Id, "Approve"), "MileageCorrectionBaseChanged");

        Assert.Equal(new MileageCorrectionValues(125000, 12499), await MileageAsync(trip.UsageId));
        Assert.Equal(1, await HistoryCountAsync(reviewerClient, trip.VehicleId, "&mileageUnderReview=true"));
        Assert.Equal("Rejeitada", (await ReadAsync(await DecideAsync(reviewerClient, request.Id, "Reject"))).Status);
    }

    [Fact]
    public async Task DepartureAlreadyChangedByAnotherApprovalIsNotOverwritten()
    {
        var (actorId, actor) = await ClientAsync(ProfileNames.Doorman);
        using var actorClient = actor;
        var (_, reviewer) = await ClientAsync(ProfileNames.TransportationDepartment);
        using var reviewerClient = reviewer;
        var trip = await SeedTripAsync(actorId, 125000, null);
        var first = await ReadAsync(await SubmitAsync(actorClient, trip.UsageId, Command(125000, null, 12500, null)));
        (await DecideAsync(reviewerClient, first.Id, "Approve")).EnsureSuccessStatusCode();
        await AssertConflictAsync(
            await SubmitAsync(actorClient, trip.UsageId, Command(125000, null, 12400, null)), "MileageCorrectionBaseChanged");

        // The API allows one pending request per trip, so the older base is written directly.
        int staleId;
        using (var scope = factory.Services.CreateScope())
        {
            var db = Db(scope);
            var stale = new SolicitacaoCorrecaoQuilometragem(
                Guid.NewGuid(), trip.UsageId, actorId, new(125000, null), new(12400, null), Reason, DateTime.UtcNow);
            db.Add(stale);
            await db.SaveChangesAsync(Ct);
            staleId = stale.Id;
        }

        await AssertConflictAsync(await DecideAsync(reviewerClient, staleId, "Approve"), "MileageCorrectionBaseChanged");
        (await ReturnAsync(actorClient, trip.UsageId, 12580)).EnsureSuccessStatusCode();
        await AssertConflictAsync(await DecideAsync(reviewerClient, staleId, "Approve"), "MileageCorrectionBaseChanged");
        Assert.Equal(new MileageCorrectionValues(12500, 12580), await MileageAsync(trip.UsageId));
    }

    [Fact]
    public async Task ReviewerWhoRegisteredTheReturnDecidesOnlyRequestsFromOtherPeople()
    {
        var (actorId, actor) = await ClientAsync(ProfileNames.Doorman);
        using var actorClient = actor;
        var (reviewerId, reviewer) = await ClientAsync(ProfileNames.TransportationDepartment);
        using var reviewerClient = reviewer;
        var trip = await SeedTripAsync(actorId, 125000, null);
        var ownTrip = await SeedTripAsync(actorId, 125000, null);
        var request = await ReadAsync(await SubmitAsync(actorClient, trip.UsageId, Command(125000, null, 12500, null)));
        (await ReturnAsync(reviewerClient, trip.UsageId, 12580, true)).EnsureSuccessStatusCode();
        (await ReturnAsync(reviewerClient, ownTrip.UsageId, 12580, true)).EnsureSuccessStatusCode();
        var own = await ReadAsync(await SubmitAsync(
            reviewerClient, ownTrip.UsageId, Command(125000, 12580, 12500, 12580)));

        var approved = await ReadAsync(await DecideAsync(reviewerClient, request.Id, "Approve"));
        Assert.Equal(reviewerId, approved.DecidedByUserId);
        Assert.Equal(new MileageCorrectionValues(12500, 12580), await MileageAsync(trip.UsageId));

        Assert.Equal(HttpStatusCode.Forbidden, (await DecideAsync(reviewerClient, own.Id, "Approve")).StatusCode);
        Assert.Equal(new MileageCorrectionValues(125000, 12580), await MileageAsync(ownTrip.UsageId));
    }

    [Theory]
    [InlineData(ProfileNames.Doorman)]
    [InlineData(ProfileNames.SecurityGuard)]
    public async Task DisputedDepartureReleasesTheVehicleAndStaysUnderReviewUntilApproval(string role)
    {
        var (actorId, actor) = await ClientAsync(role);
        using var actorClient = actor;
        var (_, reviewer) = await ClientAsync(ProfileNames.TransportationDepartment);
        using var reviewerClient = reviewer;
        var (_, administrator) = await ClientAsync(ProfileNames.Administrator);
        using var administratorClient = administrator;
        var trip = await SeedTripAsync(actorId, 125000, null);

        foreach (var refused in new[]
        {
            await ReturnAsync(actorClient, trip.UsageId, 12580),
            await ReturnAsync(actorClient, trip.UsageId, 12580, false),
            await ReturnAsync(actorClient, trip.UsageId, -1, true)
        })
        {
            Assert.Equal(HttpStatusCode.BadRequest, refused.StatusCode);
            using var problem = JsonDocument.Parse(await refused.Content.ReadAsStringAsync(Ct));
            Assert.True(problem.RootElement.GetProperty("errors").TryGetProperty("returnMileage", out _));
        }

        var response = await ReturnAsync(actorClient, trip.UsageId, 12580, true);
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        using var returned = JsonDocument.Parse(await response.Content.ReadAsStringAsync(Ct));
        Assert.Equal("Concluido", returned.RootElement.GetProperty("status").GetString());
        Assert.Equal(125000, returned.RootElement.GetProperty("departureMileage").GetInt32());
        Assert.Equal(12580, returned.RootElement.GetProperty("returnMileage").GetInt32());
        Assert.True(returned.RootElement.GetProperty("mileageUnderReview").GetBoolean());
        Assert.Equal(HttpStatusCode.Conflict, (await ReturnAsync(actorClient, trip.UsageId, 12580, true)).StatusCode);
        Assert.Equal(12580, (await CatalogEntryAsync(actorClient, trip.VehicleId)).LastReturnMileage);

        var audit = Assert.Single((await AuditsAsync(0, trip.UsageId)).Usage);
        Assert.Equal(actorId, audit.UsuarioId);
        AssertMileage(audit.DadosNovos!, 125000, 12580);
        using (var data = JsonDocument.Parse(audit.DadosNovos!))
            Assert.True(data.RootElement.GetProperty("departureMileageDisputed").GetBoolean());

        await AssertReportAsync(administratorClient, trip.UsageId, null, underReview: true);
        Assert.Equal(1, await HistoryCountAsync(reviewerClient, trip.VehicleId, "&mileageUnderReview=true"));
        Assert.Equal(0, await HistoryCountAsync(reviewerClient, trip.VehicleId, "&mileageUnderReview=false"));

        // The vehicle and the driver are free again.
        var departure = await actorClient.PostAsJsonAsync("/institutional-vehicle-usages/departures",
            new { vehicleId = trip.VehicleId, driverId = trip.DriverId, departureMileage = 12580, itinerary = "Rota fictícia" }, Ct);
        Assert.Equal(HttpStatusCode.Created, departure.StatusCode);
        using (var body = JsonDocument.Parse(await departure.Content.ReadAsStringAsync(Ct)))
            Assert.False(body.RootElement.GetProperty("mileageUnderReview").GetBoolean());

        Assert.Equal(HttpStatusCode.BadRequest,
            (await SubmitAsync(actorClient, trip.UsageId, Command(125000, 12580, 12581, 12580))).StatusCode);
        var request = await ReadAsync(await SubmitAsync(actorClient, trip.UsageId, Command(125000, 12580, 12500, 12580)));
        Assert.Equal(HttpStatusCode.Forbidden, (await DecideAsync(actorClient, request.Id, "Approve")).StatusCode);
        (await DecideAsync(reviewerClient, request.Id, "Approve")).EnsureSuccessStatusCode();

        await AssertReportAsync(administratorClient, trip.UsageId, 80, underReview: false);
        Assert.Equal(0, await HistoryCountAsync(reviewerClient, trip.VehicleId, "&mileageUnderReview=true"));
    }

    [Fact]
    public async Task DisputedFlagIsIgnoredWhenTheReturnIsNotBelowTheDeparture()
    {
        var (actorId, actor) = await ClientAsync(ProfileNames.Doorman);
        using var client = actor;
        var trip = await SeedTripAsync(actorId, 500, null);

        using var body = JsonDocument.Parse(await (await ReturnAsync(client, trip.UsageId, 500, true))
            .EnsureSuccessStatusCode().Content.ReadAsStringAsync(Ct));

        Assert.False(body.RootElement.GetProperty("mileageUnderReview").GetBoolean());
        using var audit = JsonDocument.Parse(Assert.Single((await AuditsAsync(0, trip.UsageId)).Usage).DadosNovos!);
        Assert.False(audit.RootElement.GetProperty("departureMileageDisputed").GetBoolean());
    }

    [Fact]
    public async Task HistoryFilterAppliesToItemsAndCount()
    {
        var (actorId, actor) = await ClientAsync(ProfileNames.TransportationDepartment);
        using var client = actor;
        var trip = await SeedTripAsync(actorId, 500, 600);
        await SeedUsageAsync(trip.VehicleId, trip.DriverId, actorId, 5000, 600);
        await SeedUsageAsync(trip.VehicleId, trip.DriverId, actorId, 700, null);

        Assert.Equal(3, await HistoryCountAsync(client, trip.VehicleId, ""));
        Assert.Equal(1, await HistoryCountAsync(client, trip.VehicleId, "&mileageUnderReview=true"));
        Assert.Equal(2, await HistoryCountAsync(client, trip.VehicleId, "&mileageUnderReview=false"));
        Assert.Equal(HttpStatusCode.BadRequest, (await client.GetAsync(
            "/institutional-vehicle-usages/history?mileageUnderReview=talvez", Ct)).StatusCode);
    }

    [Theory]
    [InlineData(true)]
    [InlineData(false)]
    public async Task DisputedReturnAndApprovalReachTheSameResultInAnyOrder(bool returnFirst)
    {
        var (actorId, actor) = await ClientAsync(ProfileNames.Doorman);
        using var actorClient = actor;
        var (_, reviewer) = await ClientAsync(ProfileNames.TransportationDepartment);
        using var reviewerClient = reviewer;
        var trip = await SeedTripAsync(actorId, 125000, null);
        var request = await ReadAsync(await SubmitAsync(actorClient, trip.UsageId, Command(125000, null, 12500, null)));

        var (first, second) = await RunInOrderAsync(trip.UsageId,
            () => ReturnAsync(actorClient, trip.UsageId, 12580, true),
            () => DecideAsync(reviewerClient, request.Id, "Approve"), returnFirst);

        Assert.Equal(HttpStatusCode.OK, first.StatusCode);
        Assert.Equal(HttpStatusCode.OK, second.StatusCode);
        Assert.Equal(new MileageCorrectionValues(12500, 12580), await MileageAsync(trip.UsageId));
    }

    [Theory]
    [InlineData(true)]
    [InlineData(false)]
    public async Task ReturnAndApprovalAreSerializedByTheTripLock(bool returnFirst)
    {
        var (actorId, actor) = await ClientAsync(ProfileNames.Doorman);
        using var actorClient = actor;
        var (_, reviewer) = await ClientAsync(ProfileNames.TransportationDepartment);
        using var reviewerClient = reviewer;
        var trip = await SeedTripAsync(actorId, 500, null);
        var request = await ReadAsync(await SubmitAsync(actorClient, trip.UsageId, Command(500, null, 550, null)));

        // 520 is valid for the recorded departure and invalid for the corrected one.
        var (first, second) = await RunInOrderAsync(trip.UsageId,
            () => ReturnAsync(actorClient, trip.UsageId, 520),
            () => DecideAsync(reviewerClient, request.Id, "Approve"), returnFirst);

        Assert.Equal(HttpStatusCode.OK, first.StatusCode);
        Assert.False(second.IsSuccessStatusCode);
        Assert.NotEqual(HttpStatusCode.InternalServerError, second.StatusCode);
        Assert.Equal(returnFirst ? new(500, 520) : new MileageCorrectionValues(550, null), await MileageAsync(trip.UsageId));
    }

    [Theory]
    [InlineData("submission", nameof(SolicitacaoCorrecaoQuilometragem))]
    [InlineData("approval", nameof(SolicitacaoCorrecaoQuilometragem))]
    [InlineData("approval", nameof(UsoVeiculoInstitucional))]
    public async Task AuditFailureRollsBackTheWholeOperation(string operation, string rejectedEntity)
    {
        var (actorId, actor) = await ClientAsync(ProfileNames.Doorman);
        using var actorClient = actor;
        var (_, reviewer) = await ClientAsync(ProfileNames.TransportationDepartment);
        using var reviewerClient = reviewer;
        var trip = await SeedTripAsync(actorId, 500, null);
        var command = Command(500, null, 50, null);
        var request = operation == "approval" ? await ReadAsync(await SubmitAsync(actorClient, trip.UsageId, command)) : null;

        await RejectAuditsAsync(rejectedEntity);
        try
        {
            var response = request is null
                ? await SubmitAsync(actorClient, trip.UsageId, command)
                : await DecideAsync(reviewerClient, request.Id, "Approve");
            Assert.Equal(HttpStatusCode.InternalServerError, response.StatusCode);
        }
        finally { await RejectAuditsAsync(null); }

        Assert.Equal(command.Original, await MileageAsync(trip.UsageId));
        using var scope = factory.Services.CreateScope();
        var stored = await Db(scope).SolicitacoesCorrecaoQuilometragem.AsNoTracking()
            .Where(x => x.UsoVeiculoInstitucionalId == trip.UsageId).ToListAsync(Ct);
        if (request is null) Assert.Empty(stored);
        else Assert.Equal(StatusSolicitacaoCorrecao.Pendente, Assert.Single(stored).Status);
    }

    [Fact]
    public async Task ApprovalPreservesTheReturnAuthorInReportsAndIsVisibleInTheOperationalAudit()
    {
        var (actorId, actor) = await ClientAsync(ProfileNames.Doorman);
        using var actorClient = actor;
        var (reviewerId, reviewer) = await ClientAsync(ProfileNames.TransportationDepartment);
        using var reviewerClient = reviewer;
        var (_, administrator) = await ClientAsync(ProfileNames.Administrator);
        using var administratorClient = administrator;
        var trip = await SeedTripAsync(actorId, 500, 600);
        var request = await ReadAsync(await SubmitAsync(actorClient, trip.UsageId, Command(500, 600, 550, 600)));
        (await DecideAsync(reviewerClient, request.Id, "Approve")).EnsureSuccessStatusCode();

        using var report = JsonDocument.Parse(await administratorClient.GetStringAsync(
            "/reports/institutional-fleet?from=2003-01-01&to=2003-01-01&pageSize=100", Ct));
        var row = report.RootElement.GetProperty("items").EnumerateArray()
            .Single(item => item.GetProperty("id").GetInt32() == trip.UsageId);
        Assert.Equal(50, row.GetProperty("distance").GetInt32());
        Assert.Equal(actorId, row.GetProperty("returnRecordedBy").GetProperty("userId").GetInt32());

        using var audits = JsonDocument.Parse(await reviewerClient.GetStringAsync(
            $"/audits?entity={nameof(SolicitacaoCorrecaoQuilometragem)}&recordId={request.Id}&actorUserId={reviewerId}", Ct));
        Assert.Equal(1, audits.RootElement.GetProperty("totalCount").GetInt32());
    }

    [Fact]
    public async Task VehicleCatalogShowsTheLastCompletedReturnWithoutBlockingALowerDeparture()
    {
        var (actorId, actor) = await ClientAsync(ProfileNames.Doorman);
        using var actorClient = actor;
        var (_, reviewer) = await ClientAsync(ProfileNames.TransportationDepartment);
        using var reviewerClient = reviewer;
        var trip = await SeedTripAsync(actorId, 500, null);
        Assert.Null((await CatalogEntryAsync(actorClient, trip.VehicleId)).LastReturnMileage);

        (await ReturnAsync(actorClient, trip.UsageId, 900)).EnsureSuccessStatusCode();
        // An older trip with a higher reading must not replace the latest return.
        await SeedUsageAsync(trip.VehicleId, trip.DriverId, actorId, 5000, 6000);
        Assert.Equal(900, (await CatalogEntryAsync(actorClient, trip.VehicleId)).LastReturnMileage);

        var update = await reviewerClient.PutAsJsonAsync($"/institutional-vehicles/{trip.VehicleId}",
            new { plate = trip.Plate, identification = trip.Identification, vehicleType = "Van", model = "Modelo fictício" }, Ct);
        update.EnsureSuccessStatusCode();
        Assert.Equal(900, (await update.Content.ReadFromJsonAsync<InstitutionalVehicleRecord>(Ct))!.LastReturnMileage);

        var request = await ReadAsync(await SubmitAsync(actorClient, trip.UsageId, Command(500, 900, 500, 590)));
        Assert.Equal(900, (await CatalogEntryAsync(actorClient, trip.VehicleId)).LastReturnMileage);
        (await DecideAsync(reviewerClient, request.Id, "Approve")).EnsureSuccessStatusCode();
        Assert.Equal(590, (await CatalogEntryAsync(actorClient, trip.VehicleId)).LastReturnMileage);

        var departure = await actorClient.PostAsJsonAsync("/institutional-vehicle-usages/departures",
            new { vehicleId = trip.VehicleId, driverId = trip.DriverId, departureMileage = 10, itinerary = "Rota fictícia" }, Ct);
        Assert.Equal(HttpStatusCode.Created, departure.StatusCode);
        Assert.Equal(590, (await CatalogEntryAsync(actorClient, trip.VehicleId)).LastReturnMileage);
    }

    [Fact]
    public async Task MigrationSupportsUpgradeAndDowngradeWithoutChangingTrips()
    {
        using var scope = factory.Services.CreateScope();
        var builder = new NpgsqlConnectionStringBuilder(Db(scope).Database.GetConnectionString());
        var databaseName = $"mileage1076_{Guid.NewGuid():N}";
        await using var admin = new NpgsqlConnection(builder.ConnectionString);
        await admin.OpenAsync(Ct);
        await using (var create = new NpgsqlCommand($"CREATE DATABASE \"{databaseName}\"", admin))
            await create.ExecuteNonQueryAsync(Ct);
        try
        {
            builder.Database = databaseName;
            await using var isolated = new ControleAcessoVeiculosDbContext(
                new DbContextOptionsBuilder<ControleAcessoVeiculosDbContext>().UseNpgsql(builder.ConnectionString).Options);
            var migrations = isolated.Database.GetMigrations().ToArray();
            var baseline = migrations[Array.FindIndex(migrations,
                x => x.EndsWith("_AddMileageCorrectionReview", StringComparison.Ordinal)) - 1];
            var migrator = isolated.GetService<IMigrator>();
            await migrator.MigrateAsync(baseline, cancellationToken: Ct);
            await isolated.Database.ExecuteSqlRawAsync("""
                INSERT INTO dbo.perfis (id, nome, descricao, ativo, data_criacao)
                VALUES (9001, 'Perfil fictício', 'Fixture', true, CURRENT_TIMESTAMP);
                INSERT INTO dbo.pessoas (id, nome, ativo, data_criacao)
                VALUES (9001, 'Pessoa fictícia', true, CURRENT_TIMESTAMP);
                INSERT INTO dbo.usuarios (id, email, senha_hash, pessoa_id, perfil_id, metodo_autenticacao, ativo, data_criacao)
                VALUES (9001, 'fixture@example.test', 'not-a-login-hash', 9001, 9001, 'Local', true, CURRENT_TIMESTAMP);
                INSERT INTO dbo.veiculos (id, placa, tipo, eh_institucional, ativo, data_criacao)
                VALUES (9001, 'ABC1D23', 'Van', true, true, CURRENT_TIMESTAMP);
                INSERT INTO dbo.usos_veiculos_institucionais
                    (id, veiculo_id, motorista_id, data_hora_saida, quilometragem_saida, itinerario, status, criado_por_id, data_criacao)
                VALUES (9001, 9001, 9001, '2003-01-01T12:00:00Z', 500, 'Rota fictícia', 'EmUso', 9001, CURRENT_TIMESTAMP);
                """, Ct);

            foreach (var target in new[] { null, baseline, null })
            {
                await migrator.MigrateAsync(target, cancellationToken: Ct);
                Assert.Equal(target is null, await isolated.Database.SqlQuery<bool>(
                    $"SELECT to_regclass('dbo.solicitacoes_correcao_quilometragem') IS NOT NULL AS \"Value\"").SingleAsync(Ct));
                Assert.Equal(500, await isolated.UsosVeiculosInstitucionais.Where(x => x.Id == 9001)
                    .Select(x => x.QuilometragemSaida).SingleAsync(Ct));
            }

            Assert.False(isolated.Database.HasPendingModelChanges());

            // A flagged trip or request stops the downgrade and keeps every row as it was.
            foreach (var (flag, restore) in new[]
            {
                ("""
                 UPDATE dbo.usos_veiculos_institucionais SET status = 'Concluido', quilometragem_entrada = 80,
                     data_hora_entrada = '2003-01-01T13:00:00Z' WHERE id = 9001;
                 """, "UPDATE dbo.usos_veiculos_institucionais SET quilometragem_saida = 50 WHERE id = 9001;"),
                ("""
                 INSERT INTO dbo.solicitacoes_correcao_quilometragem
                     (chave_requisicao, uso_veiculo_institucional_id, solicitado_por_id, original_saida, original_retorno,
                      proposto_saida, proposto_retorno, justificativa, solicitado_em_utc, status)
                 VALUES (gen_random_uuid(), 9001, 9001, 500, 80, 50, 80, 'Leitura fictícia conferida.', CURRENT_TIMESTAMP, 'Pendente');
                 """, "DELETE FROM dbo.solicitacoes_correcao_quilometragem;")
            })
            {
                await isolated.Database.ExecuteSqlRawAsync(flag, Ct);
                var failure = await Assert.ThrowsAsync<PostgresException>(() => migrator.MigrateAsync(baseline, cancellationToken: Ct));
                Assert.Contains("Nenhum registro foi alterado", failure.MessageText);
                Assert.EndsWith("_AllowReturnBelowDisputedDeparture", (await isolated.Database.GetAppliedMigrationsAsync(Ct)).Last());
                Assert.Equal(80, await isolated.UsosVeiculosInstitucionais.Select(x => x.QuilometragemEntrada).SingleAsync(Ct));
                await isolated.Database.ExecuteSqlRawAsync(restore, Ct);
            }

            await migrator.MigrateAsync(baseline, cancellationToken: Ct);
            Assert.Equal(80, await isolated.UsosVeiculosInstitucionais.Select(x => x.QuilometragemEntrada).SingleAsync(Ct));
        }
        finally
        {
            await using var drop = new NpgsqlCommand($"DROP DATABASE \"{databaseName}\" WITH (FORCE)", admin);
            await drop.ExecuteNonQueryAsync(Ct);
        }
    }

    private static ControleAcessoVeiculosDbContext Db(IServiceScope scope) =>
        scope.ServiceProvider.GetRequiredService<ControleAcessoVeiculosDbContext>();

    private static SubmitMileageCorrectionCommand Command(
        int departure, int? returned, int proposedDeparture, int? proposedReturn) =>
        new(Guid.NewGuid(), new(departure, returned), new(proposedDeparture, proposedReturn), Reason);

    private static string Path(int usageId) => $"/institutional-vehicle-usages/{usageId}/mileage-correction-requests";

    private static Task<HttpResponseMessage> SubmitAsync(HttpClient client, int usageId, SubmitMileageCorrectionCommand command) =>
        client.PostAsJsonAsync(Path(usageId), command, Ct);

    private static Task<HttpResponseMessage> DecideAsync(HttpClient client, int id, string decision) =>
        client.PostAsJsonAsync($"/mileage-correction-requests/{id}/decision", new { decision, justification = Reason }, Ct);

    private static Task<HttpResponseMessage> CancelAsync(HttpClient client, int id) =>
        client.PostAsJsonAsync($"/mileage-correction-requests/{id}/cancellation", new { justification = Reason }, Ct);

    private static Task<HttpResponseMessage> ReturnAsync(
        HttpClient client, int usageId, int returnMileage, bool? disputed = null) =>
        client.PostAsJsonAsync($"/institutional-vehicle-usages/{usageId}/returns",
            disputed is null ? new { returnMileage } : (object)new { returnMileage, departureMileageDisputed = disputed }, Ct);

    // Holds the trip row until both requests wait for it, so the first one always wins.
    private async Task<(HttpResponseMessage First, HttpResponseMessage Second)> RunInOrderAsync(
        int usageId, Func<Task<HttpResponseMessage>> registerReturn, Func<Task<HttpResponseMessage>> approve, bool returnFirst)
    {
        using var scope = factory.Services.CreateScope();
        var db = Db(scope);
        await using var transaction = await db.Database.BeginTransactionAsync(Ct);
        await db.Database.ExecuteSqlAsync(
            $"SELECT id FROM dbo.usos_veiculos_institucionais WHERE id = {usageId} FOR UPDATE", Ct);
        var first = returnFirst ? registerReturn() : approve();
        await WaitForBlockedSessionsAsync(db, 1);
        var second = returnFirst ? approve() : registerReturn();
        await WaitForBlockedSessionsAsync(db, 2);
        await transaction.CommitAsync(Ct);
        return (await first, await second);
    }

    private static void AssertMileage(string json, int departure, int returned)
    {
        using var data = JsonDocument.Parse(json);
        Assert.Equal(departure, data.RootElement.GetProperty("departureMileage").GetInt32());
        Assert.Equal(returned, data.RootElement.GetProperty("returnMileage").GetInt32());
    }

    private static async Task<int> HistoryCountAsync(HttpClient client, int vehicleId, string filter)
    {
        using var page = JsonDocument.Parse(await client.GetStringAsync(
            $"/institutional-vehicle-usages/history?vehicleId={vehicleId}&from=2003-01-01T00:00:00Z&to=2003-01-02T00:00:00Z{filter}", Ct));
        var items = page.RootElement.GetProperty("items").EnumerateArray().ToArray();
        Assert.All(items, item => Assert.Equal(
            item.GetProperty("returnMileage").ValueKind == JsonValueKind.Number &&
                item.GetProperty("returnMileage").GetInt32() < item.GetProperty("departureMileage").GetInt32(),
            item.GetProperty("mileageUnderReview").GetBoolean()));
        Assert.Equal(items.Length, page.RootElement.GetProperty("totalCount").GetInt32());
        return items.Length;
    }

    private static async Task AssertReportAsync(HttpClient client, int usageId, int? distance, bool underReview)
    {
        using var report = JsonDocument.Parse(await client.GetStringAsync(
            "/reports/institutional-fleet?from=2003-01-01&to=2003-01-01&pageSize=100", Ct));
        var row = report.RootElement.GetProperty("items").EnumerateArray()
            .Single(item => item.GetProperty("id").GetInt32() == usageId);
        Assert.Equal(distance, row.GetProperty("distance").Deserialize<int?>());
        Assert.Equal(underReview, row.GetProperty("mileageUnderReview").GetBoolean());
    }

    private static async Task<MileageCorrectionRecord> ReadAsync(HttpResponseMessage response)
    {
        response.EnsureSuccessStatusCode();
        return (await response.Content.ReadFromJsonAsync<MileageCorrectionRecord>(Ct))!;
    }

    private static async Task AssertConflictAsync(HttpResponseMessage response, string code)
    {
        Assert.Equal(HttpStatusCode.Conflict, response.StatusCode);
        using var body = JsonDocument.Parse(await response.Content.ReadAsStringAsync(Ct));
        Assert.Equal(code, body.RootElement.GetProperty("code").GetString());
        Assert.False(string.IsNullOrWhiteSpace(body.RootElement.GetProperty("message").GetString()));
    }

    private static async Task AssertInvalidReasonAsync(HttpResponseMessage response)
    {
        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        using var body = JsonDocument.Parse(await response.Content.ReadAsStringAsync(Ct));
        Assert.Equal("justification", Assert.Single(body.RootElement.GetProperty("errors").EnumerateObject()).Name);
    }

    private static async Task<InstitutionalVehicleRecord> CatalogEntryAsync(HttpClient client, int vehicleId) =>
        (await client.GetFromJsonAsync<InstitutionalVehicleRecord[]>("/institutional-vehicles", Ct))!
            .Single(vehicle => vehicle.Id == vehicleId);

    private static async Task WaitForBlockedSessionsAsync(ControleAcessoVeiculosDbContext db, int expected)
    {
        using var timeout = CancellationTokenSource.CreateLinkedTokenSource(Ct);
        timeout.CancelAfter(TimeSpan.FromSeconds(30));
        while (await db.Database.SqlQuery<int>(
            $"SELECT count(DISTINCT pid)::int AS \"Value\" FROM pg_locks WHERE NOT granted").SingleAsync(timeout.Token) < expected)
        {
            await Task.Delay(20, timeout.Token);
        }
    }

    private async Task<(int Id, HttpClient Client)> ClientAsync(string role)
    {
        using var scope = factory.Services.CreateScope();
        var db = Db(scope);
        var profile = await db.Perfis.SingleOrDefaultAsync(x => x.Nome == role, Ct);
        if (profile is null)
        {
            profile = new(role, "Perfil fictício de teste.");
            db.Perfis.Add(profile);
        }

        var suffix = Guid.NewGuid().ToString("N");
        var person = new Pessoa($"Usuário fictício {suffix}");
        db.Pessoas.Add(person);
        await db.SaveChangesAsync(Ct);
        var user = new Usuario($"mileage-{suffix}@example.test",
            scope.ServiceProvider.GetRequiredService<IPasswordHashService>().Hash(Password), person.Id, profile.Id);
        db.Usuarios.Add(user);
        await db.SaveChangesAsync(Ct);
        var client = factory.CreateClient();
        var login = await client.PostAsJsonAsync("/auth/login", new { email = user.Email, password = Password }, Ct);
        login.EnsureSuccessStatusCode();
        using var data = JsonDocument.Parse(await login.Content.ReadAsStringAsync(Ct));
        client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue(
            "Bearer", data.RootElement.GetProperty("accessToken").GetString());
        return (user.Id, client);
    }

    private async Task<Trip> SeedTripAsync(int actorId, int departure, int? returned)
    {
        using var scope = factory.Services.CreateScope();
        var db = Db(scope);
        var suffix = Guid.NewGuid().ToString("N");
        var vehicle = new Veiculo(TestPlate.From(suffix), "Van", $"FROTA-{suffix[..8].ToUpperInvariant()}", true);
        var driver = new Pessoa($"Motorista fictício {suffix}");
        db.AddRange(vehicle, driver);
        await db.SaveChangesAsync(Ct);
        db.Add(new MotoristaInstitucional(driver.Id, actorId, DateTime.UtcNow));
        await db.SaveChangesAsync(Ct);
        seededVehicleIds.Add(vehicle.Id);
        var usageId = await SeedUsageAsync(vehicle.Id, driver.Id, actorId, departure, returned);
        return new(usageId, vehicle.Id, driver.Id, vehicle.Placa!, vehicle.IdentificacaoVeiculo!);
    }

    private async Task<int> SeedUsageAsync(int vehicleId, int driverId, int actorId, int departure, int? returned)
    {
        using var scope = factory.Services.CreateScope();
        var db = Db(scope);
        var usage = new UsoVeiculoInstitucional(vehicleId, driverId, DepartureAt, departure, "Rota fictícia", actorId);
        if (returned is { } mileage) usage.RegistrarRetorno(DepartureAt.AddHours(1), mileage, actorId, saidaContestada: true);
        db.Add(usage);
        await db.SaveChangesAsync(Ct);
        return usage.Id;
    }

    private async Task<MileageCorrectionValues> MileageAsync(int usageId)
    {
        using var scope = factory.Services.CreateScope();
        return await Db(scope).UsosVeiculosInstitucionais.Where(x => x.Id == usageId)
            .Select(x => new MileageCorrectionValues(x.QuilometragemSaida, x.QuilometragemEntrada)).SingleAsync(Ct);
    }

    private async Task<(Auditoria[] Request, Auditoria[] Usage)> AuditsAsync(int requestId, int usageId)
    {
        using var scope = factory.Services.CreateScope();
        var db = Db(scope);
        return (
            await db.Auditorias.AsNoTracking().Where(x =>
                x.Entidade == nameof(SolicitacaoCorrecaoQuilometragem) && x.RegistroId == requestId).ToArrayAsync(Ct),
            await db.Auditorias.AsNoTracking().Where(x =>
                x.Entidade == nameof(UsoVeiculoInstitucional) && x.RegistroId == usageId).ToArrayAsync(Ct));
    }

    private async Task RejectAuditsAsync(string? entity)
    {
        using var scope = factory.Services.CreateScope();
        var sql = entity is null
            ? """
              DROP TRIGGER IF EXISTS reject_mileage1076_audit ON dbo.auditorias;
              DROP FUNCTION IF EXISTS dbo.reject_mileage1076_audit();
              """
            : $"""
              CREATE FUNCTION dbo.reject_mileage1076_audit() RETURNS trigger AS $f$
              BEGIN RAISE EXCEPTION 'forced mileage audit failure'; END; $f$ LANGUAGE plpgsql;
              CREATE TRIGGER reject_mileage1076_audit BEFORE INSERT ON dbo.auditorias
              FOR EACH ROW WHEN (NEW.entidade = '{entity}') EXECUTE FUNCTION dbo.reject_mileage1076_audit();
              """;
        await Db(scope).Database.ExecuteSqlRawAsync(sql, Ct);
    }

    private sealed record Trip(int UsageId, int VehicleId, int DriverId, string Plate, string Identification);
}
