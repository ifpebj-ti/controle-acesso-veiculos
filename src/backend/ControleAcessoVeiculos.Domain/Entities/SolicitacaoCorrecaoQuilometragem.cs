using ControleAcessoVeiculos.Domain.Enums;

namespace ControleAcessoVeiculos.Domain.Entities;

public sealed class SolicitacaoCorrecaoQuilometragem
{
    private SolicitacaoCorrecaoQuilometragem()
    {
    }

    public SolicitacaoCorrecaoQuilometragem(
        Guid chaveRequisicao,
        int usoVeiculoInstitucionalId,
        int solicitadoPorId,
        QuilometragemViagem original,
        QuilometragemViagem proposto,
        string justificativa,
        DateTime solicitadoEmUtc)
    {
        if (chaveRequisicao == Guid.Empty)
        {
            throw new ArgumentException("A chave da solicitação é obrigatória.", nameof(chaveRequisicao));
        }

        ArgumentOutOfRangeException.ThrowIfNegativeOrZero(usoVeiculoInstitucionalId);
        ArgumentOutOfRangeException.ThrowIfNegativeOrZero(solicitadoPorId);
        ArgumentNullException.ThrowIfNull(original);
        ArgumentNullException.ThrowIfNull(proposto);
        ValidateUtc(solicitadoEmUtc);
        justificativa = NormalizeReason(justificativa);
        if (original == proposto)
        {
            throw new ArgumentException("A proposta deve alterar alguma quilometragem.", nameof(proposto));
        }

        if (original.Retorno.HasValue != proposto.Retorno.HasValue)
        {
            throw new ArgumentException(
                "A correção não registra nem remove o retorno da viagem.",
                nameof(proposto));
        }

        if (proposto.EmRevisao)
        {
            throw new ArgumentException(
                "A quilometragem de retorno proposta não pode ser inferior à de saída.",
                nameof(proposto));
        }

        ChaveRequisicao = chaveRequisicao;
        UsoVeiculoInstitucionalId = usoVeiculoInstitucionalId;
        SolicitadoPorId = solicitadoPorId;
        Original = original;
        Proposto = proposto;
        Justificativa = justificativa;
        SolicitadoEmUtc = solicitadoEmUtc;
    }

    public int Id { get; private set; }
    public Guid ChaveRequisicao { get; private set; }
    public int UsoVeiculoInstitucionalId { get; private set; }
    public int SolicitadoPorId { get; private set; }
    public QuilometragemViagem Original { get; private set; } = null!;
    public QuilometragemViagem Proposto { get; private set; } = null!;
    public string Justificativa { get; private set; } = null!;
    public DateTime SolicitadoEmUtc { get; private set; }
    public StatusSolicitacaoCorrecao Status { get; private set; } = StatusSolicitacaoCorrecao.Pendente;
    public int? DecididoPorId { get; private set; }
    public DateTime? DecididoEmUtc { get; private set; }
    public string? MotivoDecisao { get; private set; }

    // PostgreSQL counts characters, not UTF-16 units, and does not store NUL in text.
    public static bool MotivoValido(string? motivo) =>
        motivo is not null &&
        !motivo.Contains('\0') &&
        motivo.Trim().EnumerateRunes().Count() is >= 10 and <= 500;

    // Null means the trip changed and the proposal no longer applies. A request that only
    // corrects the departure of an open trip survives the return: the departure it refers to
    // is the same, and the recorded return is kept as it is.
    public QuilometragemViagem? AplicarSobre(QuilometragemViagem valoresAtuais)
    {
        ArgumentNullException.ThrowIfNull(valoresAtuais);
        if (valoresAtuais == Original)
        {
            return Proposto;
        }

        return Original.Retorno is null &&
            valoresAtuais.Saida == Original.Saida &&
            valoresAtuais.Retorno >= Proposto.Saida
            ? new QuilometragemViagem(Proposto.Saida, valoresAtuais.Retorno)
            : null;
    }

    public void Aprovar(
        int revisorId,
        string motivo,
        DateTime decididoEmUtc,
        QuilometragemViagem valoresAtuais)
    {
        ValidateReviewer(revisorId);
        ValidatePending(decididoEmUtc);
        motivo = NormalizeReason(motivo);
        if (AplicarSobre(valoresAtuais) is null)
        {
            throw new InvalidOperationException("A viagem mudou depois da solicitação; revise a proposta.");
        }

        RecordDecision(StatusSolicitacaoCorrecao.Aprovada, revisorId, motivo, decididoEmUtc);
    }

    public void Rejeitar(int revisorId, string motivo, DateTime decididoEmUtc)
    {
        ValidateReviewer(revisorId);
        ValidatePending(decididoEmUtc);
        motivo = NormalizeReason(motivo);
        RecordDecision(StatusSolicitacaoCorrecao.Rejeitada, revisorId, motivo, decididoEmUtc);
    }

    public void Cancelar(int solicitanteId, string motivo, DateTime canceladoEmUtc)
    {
        ArgumentOutOfRangeException.ThrowIfNegativeOrZero(solicitanteId);
        if (solicitanteId != SolicitadoPorId)
        {
            throw new InvalidOperationException("Somente o solicitante pode cancelar a proposta pendente.");
        }

        ValidatePending(canceladoEmUtc);
        motivo = NormalizeReason(motivo);
        RecordDecision(StatusSolicitacaoCorrecao.Cancelada, solicitanteId, motivo, canceladoEmUtc);
    }

    private void ValidateReviewer(int revisorId)
    {
        ArgumentOutOfRangeException.ThrowIfNegativeOrZero(revisorId);
        if (revisorId == SolicitadoPorId)
        {
            throw new InvalidOperationException("O solicitante não pode decidir a própria proposta.");
        }
    }

    private void ValidatePending(DateTime decisionAtUtc)
    {
        ValidateUtc(decisionAtUtc);
        if (Status != StatusSolicitacaoCorrecao.Pendente)
        {
            throw new InvalidOperationException("A solicitação já recebeu uma decisão.");
        }

        if (decisionAtUtc < SolicitadoEmUtc)
        {
            throw new ArgumentOutOfRangeException(nameof(decisionAtUtc));
        }
    }

    private static void ValidateUtc(DateTime value)
    {
        if (value == default || value.Kind != DateTimeKind.Utc)
        {
            throw new ArgumentException("Informe um instante UTC válido.", nameof(value));
        }
    }

    private static string NormalizeReason(string value)
    {
        ArgumentException.ThrowIfNullOrWhiteSpace(value);
        if (!MotivoValido(value))
        {
            throw new ArgumentException(
                "O motivo deve possuir entre 10 e 500 caracteres, sem caracteres nulos.",
                nameof(value));
        }

        return value.Trim();
    }

    private void RecordDecision(
        StatusSolicitacaoCorrecao status,
        int actorId,
        string reason,
        DateTime atUtc)
    {
        Status = status;
        DecididoPorId = actorId;
        MotivoDecisao = reason;
        DecididoEmUtc = atUtc;
    }
}
