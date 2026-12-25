using ControleAcessoVeiculos.Domain.Entities;
using ControleAcessoVeiculos.Domain.Enums;

namespace ControleAcessoVeiculos.Domain.Tests;

public sealed class SolicitacaoCorrecaoQuilometragemTests
{
    private static readonly DateTime RequestedAt = new(2026, 12, 25, 12, 0, 0, DateTimeKind.Utc);
    private static readonly QuilometragemViagem Original = new(12500, 12580);
    private static readonly QuilometragemViagem Proposed = new(12050, 12580);
    private const string Reason = "Leitura conferida no hodômetro.";

    [Fact]
    public void MileageRejectsNegativeValuesAndFlagsAReturnBelowTheDeparture()
    {
        Assert.Throws<ArgumentOutOfRangeException>(() => new QuilometragemViagem(-1, null));
        Assert.Throws<ArgumentOutOfRangeException>(() => new QuilometragemViagem(0, -1));
        Assert.True(new QuilometragemViagem(100, 99).EmRevisao);
        Assert.False(new QuilometragemViagem(100, 100).EmRevisao);
        Assert.False(new QuilometragemViagem(0, null).EmRevisao);
    }

    [Fact]
    public void ApprovalByAnotherPersonKeepsBothSnapshots()
    {
        var request = Create();
        request.Aprovar(20, Reason, RequestedAt.AddMinutes(1), Original);
        Assert.Equal(StatusSolicitacaoCorrecao.Aprovada, request.Status);
        Assert.Equal(20, request.DecididoPorId);
        Assert.Equal(Original, request.Original);
        Assert.Equal(Proposed, request.Proposto);
    }

    [Fact]
    public void ApprovalOfAChangedTripKeepsTheRequestPending()
    {
        var request = Create();
        Assert.Throws<InvalidOperationException>(() =>
            request.Aprovar(20, Reason, RequestedAt, new QuilometragemViagem(12500, 12600)));
        AssertPending(request);
    }

    [Theory]
    [InlineData(125000, 12580, 12580)] // The return below the mistyped departure.
    [InlineData(125000, 125080, 125080)]
    [InlineData(125000, 12500, 12500)]
    [InlineData(125000, 12499, null)] // The proposal would leave the return below it.
    [InlineData(125001, 12580, null)]
    [InlineData(125001, null, null)]
    public void DepartureOnlyRequestSurvivesTheReturnWhenTheDepartureIsTheSame(
        int currentDeparture, int? currentReturn, int? resultingReturn)
    {
        var request = Create(new QuilometragemViagem(125000, null), new QuilometragemViagem(12500, null));
        var current = new QuilometragemViagem(currentDeparture, currentReturn);
        var expected = resultingReturn is null ? null : new QuilometragemViagem(12500, resultingReturn);

        Assert.Equal(expected, request.AplicarSobre(current));
        if (expected is null)
        {
            Assert.Throws<InvalidOperationException>(() => request.Aprovar(20, Reason, RequestedAt, current));
            AssertPending(request);
            return;
        }

        request.Aprovar(20, Reason, RequestedAt, current);
        Assert.Equal(StatusSolicitacaoCorrecao.Aprovada, request.Status);
    }

    [Fact]
    public void RequestAcceptsAFlaggedTripButNeverProposesOne()
    {
        var flagged = new QuilometragemViagem(125000, 12580);
        var proposed = new QuilometragemViagem(12500, 12580);

        Assert.Equal(proposed, Create(flagged, proposed).AplicarSobre(flagged));
        Assert.Throws<ArgumentException>(() => Create(flagged, new QuilometragemViagem(12581, 12580)));
    }

    [Fact]
    public void RequesterCannotDecideAndNobodyElseCanCancel()
    {
        var request = Create();
        Assert.Throws<InvalidOperationException>(() => request.Aprovar(10, Reason, RequestedAt, Original));
        Assert.Throws<InvalidOperationException>(() => request.Rejeitar(10, Reason, RequestedAt));
        Assert.Throws<InvalidOperationException>(() => request.Cancelar(20, Reason, RequestedAt));
        AssertPending(request);
    }

    [Theory]
    [InlineData(StatusSolicitacaoCorrecao.Aprovada)]
    [InlineData(StatusSolicitacaoCorrecao.Rejeitada)]
    [InlineData(StatusSolicitacaoCorrecao.Cancelada)]
    public void TerminalDecisionCannotBeOverwritten(StatusSolicitacaoCorrecao state)
    {
        var request = Create();
        if (state == StatusSolicitacaoCorrecao.Aprovada) request.Aprovar(20, Reason, RequestedAt, Original);
        else if (state == StatusSolicitacaoCorrecao.Rejeitada) request.Rejeitar(20, Reason, RequestedAt);
        else request.Cancelar(10, Reason, RequestedAt);

        Assert.Throws<InvalidOperationException>(() => request.Aprovar(30, Reason, RequestedAt, Original));
        Assert.Throws<InvalidOperationException>(() => request.Rejeitar(30, Reason, RequestedAt));
        Assert.Throws<InvalidOperationException>(() => request.Cancelar(10, Reason, RequestedAt));
        Assert.Equal(state, request.Status);
    }

    [Fact]
    public void RequestRejectsUnchangedValuesAndAnyChangeToTheExistenceOfTheReturn()
    {
        Assert.Throws<ArgumentException>(() => Create(proposed: new QuilometragemViagem(12500, 12580)));
        Assert.Throws<ArgumentException>(() => Create(proposed: new QuilometragemViagem(12050, null)));
        Assert.Throws<ArgumentException>(() =>
            Create(original: new QuilometragemViagem(12500, null), proposed: new QuilometragemViagem(12500, 12580)));
    }

    [Theory]
    [InlineData(9)]
    [InlineData(501)]
    public void ReasonsMustStayWithinTheLimits(int length)
    {
        var reason = new string('x', length);
        Assert.Throws<ArgumentException>(() => Create(reason: reason));
        var request = Create();
        Assert.Throws<ArgumentException>(() => request.Aprovar(20, reason, RequestedAt, Original));
        Assert.Throws<ArgumentException>(() => request.Rejeitar(20, reason, RequestedAt));
        Assert.Throws<ArgumentException>(() => request.Cancelar(10, reason, RequestedAt));
        AssertPending(request);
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
    public void ReasonsCountCharactersAndRefuseNul(string reason, bool valid)
    {
        if (valid)
        {
            var request = Create(reason: reason);
            request.Rejeitar(20, reason, RequestedAt);
            Assert.Equal(reason, request.Justificativa);
            Assert.Equal(reason, request.MotivoDecisao);
            return;
        }

        Assert.Throws<ArgumentException>(() => Create(reason: reason));
        var pending = Create();
        Assert.Throws<ArgumentException>(() => pending.Aprovar(20, reason, RequestedAt, Original));
        Assert.Throws<ArgumentException>(() => pending.Rejeitar(20, reason, RequestedAt));
        Assert.Throws<ArgumentException>(() => pending.Cancelar(10, reason, RequestedAt));
        AssertPending(pending);
    }

    [Fact]
    public void DecisionCannotPrecedeTheRequest()
    {
        var request = Create();
        Assert.Throws<ArgumentOutOfRangeException>(() =>
            request.Aprovar(20, Reason, RequestedAt.AddTicks(-1), Original));
        AssertPending(request);
    }

    [Fact]
    public void CorrectingATripKeepsItsStatusTimesAndReturnAuthor()
    {
        var usage = new UsoVeiculoInstitucional(1, 2, RequestedAt, 12500, "Rota fictícia", 10);
        usage.RegistrarRetorno(RequestedAt.AddHours(1), 12580, 11);

        usage.CorrigirQuilometragem(new QuilometragemViagem(12050, 12080), RequestedAt.AddHours(2));

        Assert.Equal(12050, usage.QuilometragemSaida);
        Assert.Equal(12080, usage.QuilometragemEntrada);
        Assert.Equal(StatusUsoVeiculoInstitucional.Concluido, usage.Status);
        Assert.Equal(RequestedAt.AddHours(1), usage.DataHoraEntrada);
        Assert.Equal(11, usage.AtualizadoPorId);
        Assert.Equal(RequestedAt.AddHours(2), usage.DataAlteracao);
    }

    [Fact]
    public void CorrectionCannotLeaveTheReturnBelowTheDeparture()
    {
        var usage = new UsoVeiculoInstitucional(1, 2, RequestedAt, 125000, "Rota fictícia", 10);
        usage.RegistrarRetorno(RequestedAt.AddHours(1), 12580, 11, saidaContestada: true);

        Assert.Throws<ArgumentException>(() =>
            usage.CorrigirQuilometragem(new QuilometragemViagem(12581, 12580), RequestedAt));

        Assert.Equal(125000, usage.QuilometragemSaida);
        Assert.Equal(12580, usage.QuilometragemEntrada);
    }

    [Fact]
    public void CorrectionCannotCloseAnOpenTrip()
    {
        var usage = new UsoVeiculoInstitucional(1, 2, RequestedAt, 12500, "Rota fictícia", 10);

        Assert.Throws<InvalidOperationException>(() =>
            usage.CorrigirQuilometragem(new QuilometragemViagem(12050, 12080), RequestedAt));

        Assert.Equal(12500, usage.QuilometragemSaida);
        Assert.Null(usage.QuilometragemEntrada);
    }

    private static SolicitacaoCorrecaoQuilometragem Create(
        QuilometragemViagem? original = null, QuilometragemViagem? proposed = null, string reason = Reason) =>
        new(Guid.NewGuid(), 1, 10, original ?? Original, proposed ?? Proposed, reason, RequestedAt);

    private static void AssertPending(SolicitacaoCorrecaoQuilometragem request)
    {
        Assert.Equal(StatusSolicitacaoCorrecao.Pendente, request.Status);
        Assert.Null(request.DecididoPorId);
        Assert.Null(request.DecididoEmUtc);
        Assert.Null(request.MotivoDecisao);
    }
}
