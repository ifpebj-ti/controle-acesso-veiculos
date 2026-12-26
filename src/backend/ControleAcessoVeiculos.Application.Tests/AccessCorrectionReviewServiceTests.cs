using ControleAcessoVeiculos.Application.AccessRecords;
using ControleAcessoVeiculos.Domain.Enums;

namespace ControleAcessoVeiculos.Application.Tests;

public sealed class AccessCorrectionReviewServiceTests
{
    private static readonly DateTimeOffset Now = new(2026, 11, 30, 12, 0, 0, TimeSpan.Zero);

    [Fact]
    public async Task SubmitNormalizesBothSnapshotsBeforePassingThemToPersistence()
    {
        var store = new RecordingStore();
        var service = new AccessCorrectionReviewService(store, new FixedTimeProvider());
        var command = ValidCommand() with
        {
            Original = new(" visitante ", " Visita ", " "),
            Proposed = new(" visitante ", " Atendimento ", " observacao "),
            Justification = "  Motivo de teste  "
        };
        var token = TestContext.Current.CancellationToken;
        var result = await service.SubmitAsync(42, command, 7, token);

        Assert.Same(store.Submitted, result);
        Assert.Equal((42, 7, Now.UtcDateTime, token), store.SubmissionContext);
        var received = Assert.IsType<SubmitAccessCorrectionCommand>(store.Command);
        Assert.Equal(command.RequestKey, received.RequestKey);
        Assert.Equal(new(AccessCategoryNames.Visitor, "Visita", null), received.Original);
        Assert.Equal(new(AccessCategoryNames.Visitor, "Atendimento", "observacao"), received.Proposed);
        Assert.Equal("Motivo de teste", received.Justification);
    }

    [Fact]
    public async Task SubmitReportsMissingSnapshotsAndInvalidIdentifiersWithoutPersistence()
    {
        var store = new RecordingStore();
        var service = new AccessCorrectionReviewService(store, new FixedTimeProvider());
        var command = new SubmitAccessCorrectionCommand(Guid.Empty, null!, null!, "Motivo de teste");
        var token = TestContext.Current.CancellationToken;

        var result = await service.SubmitAsync(0, command, 13, token);
        Assert.Equal(AccessCorrectionOperationStatus.Invalid, result.Status);
        Assert.Equal(new[] { "original", "proposed", "request", "requestKey" }, result.Errors!.Keys.Order());
        var invalidActor = await service.SubmitAsync(42, ValidCommand(), 0, token);
        Assert.Equal(AccessCorrectionOperationStatus.Invalid, invalidActor.Status);
        Assert.Equal("request", Assert.Single(invalidActor.Errors!).Key);
        Assert.Null(store.Command);
    }

    [Fact]
    public async Task SubmitSeparatesSnapshotSpecificErrorsFromTheSharedJustification()
    {
        var store = new RecordingStore();
        var service = new AccessCorrectionReviewService(store, new FixedTimeProvider());
        var command = ValidCommand() with
        {
            Original = new("Invalida", "Visita", null),
            Proposed = new(AccessCategoryNames.Visitor, "", new string('a', 1001)),
            Justification = "curta"
        };
        var result = await service.SubmitAsync(42, command, 7, TestContext.Current.CancellationToken);

        Assert.Equal(AccessCorrectionOperationStatus.Invalid, result.Status);
        Assert.Equal(new[] { "justification", "original.categoryName", "proposed.objective", "proposed.observation" },
            result.Errors!.Keys.Order());
        Assert.Null(store.Command);
    }

    [Theory]
    [InlineData(0, 7, StatusSolicitacaoCorrecao.Aprovada, 10, "request")]
    [InlineData(42, 0, StatusSolicitacaoCorrecao.Aprovada, 10, "request")]
    [InlineData(42, 7, StatusSolicitacaoCorrecao.Pendente, 10, "decision")]
    [InlineData(42, 7, StatusSolicitacaoCorrecao.Aprovada, 0, "justification")]
    [InlineData(42, 7, StatusSolicitacaoCorrecao.Aprovada, 9, "justification")]
    [InlineData(42, 7, StatusSolicitacaoCorrecao.Aprovada, 501, "justification")]
    public async Task DecideRejectsInvalidRequestsBeforePersistence(
        int requestId, int actorId, StatusSolicitacaoCorrecao decision, int reasonLength, string expectedKey)
    {
        var store = new RecordingStore();
        var service = new AccessCorrectionReviewService(store, new FixedTimeProvider());
        var result = await service.DecideAsync(requestId, decision, $" {new string('a', reasonLength)} ", actorId,
            TestContext.Current.CancellationToken);

        Assert.Equal(AccessCorrectionOperationStatus.Invalid, result.Status);
        Assert.Equal(expectedKey, Assert.Single(result.Errors!).Key);
        Assert.Null(store.Decision);
    }

    [Theory]
    [InlineData(StatusSolicitacaoCorrecao.Aprovada, 10)]
    [InlineData(StatusSolicitacaoCorrecao.Rejeitada, 500)]
    [InlineData(StatusSolicitacaoCorrecao.Cancelada, 10)]
    public async Task DecidePassesTheTrimmedReasonAndPreservesTheStoreOutcome(
        StatusSolicitacaoCorrecao decision, int reasonLength)
    {
        var store = new RecordingStore();
        var service = new AccessCorrectionReviewService(store, new FixedTimeProvider());
        var token = TestContext.Current.CancellationToken;
        var reason = new string('a', reasonLength);
        var result = await service.DecideAsync(42, decision, $" {reason} ", 7, token);

        Assert.Same(store.Decided, result);
        Assert.Equal((42, decision, reason, 7, Now.UtcDateTime, token), store.Decision);
    }

    private static SubmitAccessCorrectionCommand ValidCommand() => new(
        Guid.Parse("ca13c8ea-32f4-431a-85a7-a62e30eb881d"),
        new(AccessCategoryNames.Visitor, "Visita", null),
        new(AccessCategoryNames.Visitor, "Atendimento", null),
        "Motivo de teste");

    private sealed class FixedTimeProvider : TimeProvider
    {
        public override DateTimeOffset GetUtcNow() => Now;
    }

    private sealed class RecordingStore : IAccessCorrectionReviewStore
    {
        public AccessCorrectionOperationResult Submitted { get; } = new(AccessCorrectionOperationStatus.Success);
        public AccessCorrectionOperationResult Decided { get; } = new(AccessCorrectionOperationStatus.Conflict);
        public SubmitAccessCorrectionCommand? Command { get; private set; }
        public (int RecordId, int ActorId, DateTime NowUtc, CancellationToken Token)? SubmissionContext { get; private set; }
        public (int RequestId, StatusSolicitacaoCorrecao Status, string Reason, int ActorId, DateTime NowUtc, CancellationToken Token)?
            Decision
        { get; private set; }

        public Task<AccessCorrectionOperationResult> SubmitAsync(int accessRecordId, SubmitAccessCorrectionCommand command,
            int actorId, DateTime nowUtc, CancellationToken cancellationToken)
        {
            Command = command;
            SubmissionContext = (accessRecordId, actorId, nowUtc, cancellationToken);
            return Task.FromResult(Submitted);
        }

        public Task<AccessCorrectionOperationResult> DecideAsync(int requestId, StatusSolicitacaoCorrecao decision,
            string reason, int actorId, DateTime nowUtc, CancellationToken cancellationToken)
        {
            Decision = (requestId, decision, reason, actorId, nowUtc, cancellationToken);
            return Task.FromResult(Decided);
        }

        public Task<AccessCorrectionRecord?> GetAsync(int requestId, int actorId, bool canReview, CancellationToken cancellationToken) =>
            throw new NotSupportedException();

        public Task<AccessCorrectionRecord?> GetByKeyAsync(Guid requestKey, int actorId, bool canReview, CancellationToken cancellationToken) =>
            throw new NotSupportedException();

        public Task<AccessCorrectionPage> SearchAsync(int actorId, bool canReview, StatusSolicitacaoCorrecao? status,
            int page, int pageSize, CancellationToken cancellationToken) => throw new NotSupportedException();
    }
}
