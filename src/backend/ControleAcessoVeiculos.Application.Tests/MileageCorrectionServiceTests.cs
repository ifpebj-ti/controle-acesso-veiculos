using ControleAcessoVeiculos.Application.InstitutionalVehicleUsages;
using ControleAcessoVeiculos.Domain.Enums;

namespace ControleAcessoVeiculos.Application.Tests;

public sealed class MileageCorrectionServiceTests
{
    private static readonly DateTimeOffset Now = new(2026, 12, 25, 12, 0, 0, TimeSpan.Zero);

    [Fact]
    public async Task SubmitTrimsTheJustificationAndUsesTheInjectedClock()
    {
        var store = new RecordingStore();
        var command = ValidCommand() with { Justification = "  Motivo de teste  " };
        var result = await Service(store).SubmitAsync(42, command, 7, TestContext.Current.CancellationToken);

        Assert.Equal(MileageCorrectionStatus.Created, result.Status);
        Assert.Equal((42, command with { Justification = "Motivo de teste" }, 7, Now.UtcDateTime), store.Submission);
    }

    public static TheoryData<int?, int?, int?, int?, string> InvalidValues => new()
    {
        { null, null, 100, null, "original.departureMileage" },
        { 100, null, null, null, "proposed.departureMileage" },
        { 100, null, -1, null, "proposed.departureMileage" },
        { 100, 200, 201, 200, "proposed.returnMileage" },
        { 100, 90, 95, 90, "proposed.returnMileage" },
        { 100, 90, 100, 90, "proposed.returnMileage" },
        { 100, -1, 100, 200, "original.returnMileage" },
        { 100, null, 100, 200, "proposed.returnMileage" },
        { 100, 200, 90, null, "proposed.returnMileage" },
        { 100, 200, 100, 200, "proposed" }
    };

    [Theory]
    [MemberData(nameof(InvalidValues))]
    public async Task SubmitRejectsInvalidMileageBeforePersistence(
        int? originalDeparture, int? originalReturn, int? proposedDeparture, int? proposedReturn, string field)
    {
        var store = new RecordingStore();
        var command = ValidCommand() with
        {
            Original = new(originalDeparture, originalReturn),
            Proposed = new(proposedDeparture, proposedReturn)
        };
        var result = await Service(store).SubmitAsync(42, command, 7, TestContext.Current.CancellationToken);

        Assert.Equal(MileageCorrectionStatus.Invalid, result.Status);
        Assert.Equal(field, Assert.Single(result.Errors!).Key);
        Assert.Null(store.Submission);
    }

    [Fact]
    public async Task SubmitAcceptsATripWhoseReturnIsBelowTheDeparture()
    {
        var store = new RecordingStore();
        var command = ValidCommand() with { Original = new(125000, 12580), Proposed = new(12500, 12580) };
        await Service(store).SubmitAsync(42, command, 7, TestContext.Current.CancellationToken);

        Assert.Equal(command, store.Submission!.Value.Command);
    }

    [Fact]
    public async Task SubmitReportsMissingSnapshotsKeyReasonAndIdentifiers()
    {
        var store = new RecordingStore();
        var result = await Service(store).SubmitAsync(
            0, new(Guid.Empty, null!, null!, null!), 7, TestContext.Current.CancellationToken);

        Assert.Equal(MileageCorrectionStatus.Invalid, result.Status);
        Assert.Equal(
            ["justification", "original.departureMileage", "proposed.departureMileage", "request", "requestKey"],
            result.Errors!.Keys.Order(StringComparer.Ordinal));
        Assert.Null(store.Submission);
    }

    [Theory]
    [InlineData(0, 7, StatusSolicitacaoCorrecao.Aprovada, 10, "request")]
    [InlineData(42, 0, StatusSolicitacaoCorrecao.Aprovada, 10, "request")]
    [InlineData(42, 7, StatusSolicitacaoCorrecao.Pendente, 10, "decision")]
    [InlineData(42, 7, StatusSolicitacaoCorrecao.Rejeitada, 9, "justification")]
    [InlineData(42, 7, StatusSolicitacaoCorrecao.Rejeitada, 501, "justification")]
    public async Task DecideRejectsInvalidInputBeforePersistence(
        int requestId, int actorId, StatusSolicitacaoCorrecao decision, int reasonLength, string field)
    {
        var store = new RecordingStore();
        var result = await Service(store).DecideAsync(requestId, decision, $" {new string('a', reasonLength)} ",
            actorId, TestContext.Current.CancellationToken);

        Assert.Equal(MileageCorrectionStatus.Invalid, result.Status);
        Assert.Equal(field, Assert.Single(result.Errors!).Key);
        Assert.Null(store.Decision);
    }

    [Theory]
    [InlineData(StatusSolicitacaoCorrecao.Aprovada, 10)]
    [InlineData(StatusSolicitacaoCorrecao.Rejeitada, 500)]
    [InlineData(StatusSolicitacaoCorrecao.Cancelada, 10)]
    public async Task DecidePassesTheTrimmedReasonToTheStore(StatusSolicitacaoCorrecao decision, int reasonLength)
    {
        var store = new RecordingStore();
        var reason = new string('a', reasonLength);
        var result = await Service(store).DecideAsync(42, decision, $" {reason} ", 7, TestContext.Current.CancellationToken);

        Assert.Equal(MileageCorrectionStatus.Success, result.Status);
        Assert.Equal((42, decision, reason, 7, Now.UtcDateTime), store.Decision);
    }

    public static TheoryData<string, bool> ReasonLimits => new()
    {
        { string.Concat(Enumerable.Repeat("🚐", 9)), false },
        { string.Concat(Enumerable.Repeat("🚐", 10)), true },
        { string.Concat(Enumerable.Repeat("🚐", 500)), true },
        { string.Concat(Enumerable.Repeat("🚐", 501)), false },
        { "Motivo com \0 caractere nulo.", false },
        { "Motivo com nulo no fim.\0", false }
    };

    [Theory]
    [MemberData(nameof(ReasonLimits))]
    public async Task ReasonsCountCharactersAndRefuseNul(string reason, bool valid)
    {
        var store = new RecordingStore();
        var submitted = await Service(store).SubmitAsync(
            42, ValidCommand() with { Justification = reason }, 7, TestContext.Current.CancellationToken);
        var decided = await Service(store).DecideAsync(
            42, StatusSolicitacaoCorrecao.Aprovada, reason, 7, TestContext.Current.CancellationToken);

        Assert.Equal(valid, store.Submission is not null);
        Assert.Equal(valid, store.Decision is not null);
        if (!valid)
        {
            Assert.Equal("justification", Assert.Single(submitted.Errors!).Key);
            Assert.Equal("justification", Assert.Single(decided.Errors!).Key);
        }
    }

    private static MileageCorrectionService Service(RecordingStore store) => new(store, new FixedTimeProvider());

    private static SubmitMileageCorrectionCommand ValidCommand() => new(
        Guid.Parse("ca13c8ea-32f4-431a-85a7-a62e30eb881d"), new(12500, null), new(12050, null), "Motivo de teste");

    private sealed class FixedTimeProvider : TimeProvider
    {
        public override DateTimeOffset GetUtcNow() => Now;
    }

    private sealed class RecordingStore : IMileageCorrectionStore
    {
        public (int UsageId, SubmitMileageCorrectionCommand Command, int ActorId, DateTime NowUtc)? Submission { get; private set; }
        public (int RequestId, StatusSolicitacaoCorrecao Status, string Reason, int ActorId, DateTime NowUtc)? Decision { get; private set; }

        public Task<MileageCorrectionResult> SubmitAsync(int usageId, SubmitMileageCorrectionCommand command,
            int actorId, DateTime nowUtc, CancellationToken cancellationToken)
        {
            Submission = (usageId, command, actorId, nowUtc);
            return Task.FromResult(new MileageCorrectionResult(MileageCorrectionStatus.Created));
        }

        public Task<MileageCorrectionResult> DecideAsync(int requestId, StatusSolicitacaoCorrecao decision,
            string reason, int actorId, DateTime nowUtc, CancellationToken cancellationToken)
        {
            Decision = (requestId, decision, reason, actorId, nowUtc);
            return Task.FromResult(new MileageCorrectionResult(MileageCorrectionStatus.Success));
        }

        public Task<MileageCorrectionRecord?> GetAsync(int requestId, int actorId, bool canReview,
            CancellationToken cancellationToken) => throw new NotSupportedException();

        public Task<MileageCorrectionRecord?> GetByKeyAsync(Guid requestKey, int actorId, bool canReview,
            CancellationToken cancellationToken) => throw new NotSupportedException();

        public Task<MileageCorrectionPage> SearchAsync(int actorId, bool canReview, StatusSolicitacaoCorrecao? status,
            int page, int pageSize, CancellationToken cancellationToken) => throw new NotSupportedException();
    }
}
