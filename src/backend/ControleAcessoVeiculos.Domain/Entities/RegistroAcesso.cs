using ControleAcessoVeiculos.Domain.Enums;

namespace ControleAcessoVeiculos.Domain.Entities;

public class RegistroAcesso
{
    public const int PrazoSaidaMinimoEmMinutos = 1;
    public const int PrazoSaidaMaximoEmMinutos = 120;

    private RegistroAcesso()
    {
    }

    public RegistroAcesso(
        int veiculoId,
        int pessoaId,
        int categoriaAcessoId,
        DateTime dataHoraEntrada,
        string objetivo,
        int criadoPorId,
        string? observacao = null,
        int? autorizacaoVeiculoEventoId = null)
    {
        ArgumentOutOfRangeException.ThrowIfNegativeOrZero(veiculoId);
        ArgumentOutOfRangeException.ThrowIfNegativeOrZero(pessoaId);
        ArgumentOutOfRangeException.ThrowIfNegativeOrZero(categoriaAcessoId);
        ArgumentOutOfRangeException.ThrowIfNegativeOrZero(criadoPorId);
        ArgumentException.ThrowIfNullOrWhiteSpace(objetivo);

        if (autorizacaoVeiculoEventoId is <= 0)
        {
            throw new ArgumentOutOfRangeException(nameof(autorizacaoVeiculoEventoId));
        }

        VeiculoId = veiculoId;
        PessoaId = pessoaId;
        CategoriaAcessoId = categoriaAcessoId;
        DataHoraEntrada = dataHoraEntrada;
        Objetivo = objetivo;
        CriadoPorId = criadoPorId;
        Status = StatusRegistroAcesso.Aberto;
        Observacao = observacao;
        AutorizacaoVeiculoEventoId = autorizacaoVeiculoEventoId;
        DataCriacao = DateTime.UtcNow;
    }

    public int Id { get; private set; }
    public int VeiculoId { get; private set; }
    public int PessoaId { get; private set; }
    public int CategoriaAcessoId { get; private set; }
    public int? AutorizacaoVeiculoEventoId { get; private set; }
    public DateTime DataHoraEntrada { get; private set; }
    public DateTime? DataHoraSaida { get; private set; }

    /// <summary>When a quick entry should have left. It only warns: nothing closes or blocks the access.</summary>
    public DateTime? PrazoSaida { get; private set; }

    public TipoEncerramentoAcesso? TipoEncerramento { get; private set; }
    public MotivoEncerramentoExcepcional? MotivoEncerramentoExcepcional { get; private set; }
    public string? ObservacaoEncerramentoExcepcional { get; private set; }
    public DateTime? DataHoraRegularizacao { get; private set; }
    public string Objetivo { get; private set; } = null!;
    public StatusRegistroAcesso Status { get; private set; }
    public int CriadoPorId { get; private set; }
    public int? AtualizadoPorId { get; private set; }
    public int? EncerradoPorId { get; private set; }
    public string? Observacao { get; private set; }
    public DateTime DataCriacao { get; private set; }
    public DateTime? DataAlteracao { get; private set; }

    /// <summary>Counts from the official entry.</summary>
    public void DefinirPrazoSaida(int minutos)
    {
        if (Status != StatusRegistroAcesso.Aberto || PrazoSaida.HasValue)
        {
            throw new InvalidOperationException("O prazo só pode ser definido uma vez, em um acesso aberto.");
        }

        PrazoSaida = CalcularPrazo(DataHoraEntrada, minutos);
    }

    /// <summary>Counts from the current deadline, or from now when it has already passed.</summary>
    public void ProrrogarPrazoSaida(int minutos, DateTime agora, int atualizadoPorId)
    {
        ArgumentOutOfRangeException.ThrowIfNegativeOrZero(atualizadoPorId);

        if (Status != StatusRegistroAcesso.Aberto || PrazoSaida is not { } atual)
        {
            throw new InvalidOperationException("Só um acesso aberto com prazo pode receber mais tempo.");
        }

        PrazoSaida = CalcularPrazo(atual > agora ? atual : agora, minutos);
        AtualizadoPorId = atualizadoPorId;
        DataAlteracao = agora;
    }

    // Milliseconds survive the round trip through PostgreSQL and through a JavaScript date, so the
    // deadline that a person saw can be compared with the stored one.
    private static DateTime CalcularPrazo(DateTime inicio, int minutos)
    {
        ArgumentOutOfRangeException.ThrowIfLessThan(minutos, PrazoSaidaMinimoEmMinutos);
        ArgumentOutOfRangeException.ThrowIfGreaterThan(minutos, PrazoSaidaMaximoEmMinutos);
        var prazo = inicio.AddMinutes(minutos);
        return prazo.AddTicks(-(prazo.Ticks % TimeSpan.TicksPerMillisecond));
    }

    public void RegistrarSaida(DateTime dataHoraSaida, int atualizadoPorId)
    {
        ArgumentOutOfRangeException.ThrowIfNegativeOrZero(atualizadoPorId);

        if (Status == StatusRegistroAcesso.Encerrado)
        {
            throw new InvalidOperationException("O registro de acesso já está encerrado.");
        }

        if (dataHoraSaida < DataHoraEntrada)
        {
            throw new ArgumentException(
                "A data e hora de saída não pode ser anterior à entrada.",
                nameof(dataHoraSaida));
        }

        DataHoraSaida = dataHoraSaida;
        TipoEncerramento = TipoEncerramentoAcesso.Regular;
        AtualizadoPorId = atualizadoPorId;
        EncerradoPorId = atualizadoPorId;
        Status = StatusRegistroAcesso.Encerrado;
        DataAlteracao = DateTime.UtcNow;
    }

    /// <param name="dataHoraRegularizacao">The instant that frees the vehicle when nobody saw the exit.</param>
    /// <param name="registradoEm">When the closure was typed, if the vehicle was free before that.</param>
    public void RegistrarEncerramentoExcepcional(
        MotivoEncerramentoExcepcional motivo,
        string observacao,
        DateTime? dataHoraSaidaObservada,
        DateTime dataHoraRegularizacao,
        int atualizadoPorId,
        DateTime? registradoEm = null)
    {
        ArgumentOutOfRangeException.ThrowIfNegativeOrZero(atualizadoPorId);
        ArgumentException.ThrowIfNullOrWhiteSpace(observacao);

        if (!Enum.IsDefined(motivo))
        {
            throw new ArgumentOutOfRangeException(nameof(motivo));
        }

        if (Status != StatusRegistroAcesso.Aberto)
        {
            throw new InvalidOperationException("O registro de acesso já está encerrado.");
        }

        if (dataHoraRegularizacao < DataHoraEntrada)
        {
            throw new ArgumentOutOfRangeException(nameof(dataHoraRegularizacao));
        }

        if (dataHoraSaidaObservada.HasValue &&
            (dataHoraSaidaObservada.Value < DataHoraEntrada ||
                dataHoraSaidaObservada.Value > dataHoraRegularizacao))
        {
            throw new ArgumentOutOfRangeException(nameof(dataHoraSaidaObservada));
        }

        DataHoraSaida = dataHoraSaidaObservada;
        TipoEncerramento = TipoEncerramentoAcesso.Excepcional;
        MotivoEncerramentoExcepcional = motivo;
        ObservacaoEncerramentoExcepcional = observacao.Trim();
        DataHoraRegularizacao = dataHoraRegularizacao;
        AtualizadoPorId = atualizadoPorId;
        EncerradoPorId = atualizadoPorId;
        Status = StatusRegistroAcesso.Encerrado;
        DataAlteracao = registradoEm ?? dataHoraRegularizacao;
    }

    /// <summary>The instant that freed the vehicle: the exit, or the exceptional closure when nobody saw it.</summary>
    public DateTime? DataHoraFimPermanencia => DataHoraSaida ?? DataHoraRegularizacao;

    /// <summary>
    /// Another presence shows that the vehicle had left even earlier. The exit itself stays unknown.
    /// </summary>
    public void AnteciparLimiteDaSaida(DateTime limite, int atualizadoPorId, DateTime registradoEm)
    {
        ArgumentOutOfRangeException.ThrowIfNegativeOrZero(atualizadoPorId);

        if (Status != StatusRegistroAcesso.Encerrado || DataHoraSaida.HasValue ||
            MotivoEncerramentoExcepcional != Enums.MotivoEncerramentoExcepcional.RegistroDeSaidaOmitido)
        {
            throw new InvalidOperationException("Só um acesso encerrado sem hora de saída tem limite para antecipar.");
        }

        if (limite <= DataHoraEntrada || limite >= DataHoraRegularizacao)
        {
            throw new ArgumentOutOfRangeException(nameof(limite));
        }

        DataHoraRegularizacao = limite;
        AtualizadoPorId = atualizadoPorId;
        DataAlteracao = registradoEm;
    }

    /// <summary>
    /// The same stay typed again after its paper line was refused. The closure already happened, so it
    /// keeps its time, its reason and who registered it.
    /// </summary>
    public void RepetirEncerramento(RegistroAcesso anterior)
    {
        ArgumentNullException.ThrowIfNull(anterior);

        if (Status != StatusRegistroAcesso.Aberto || anterior.Status != StatusRegistroAcesso.Encerrado)
        {
            throw new InvalidOperationException("Só um acesso aberto repete o encerramento de outro já encerrado.");
        }

        if (anterior.DataHoraFimPermanencia < DataHoraEntrada)
        {
            throw new ArgumentException(
                "O encerramento não pode ser anterior à entrada.",
                nameof(anterior));
        }

        DataHoraSaida = anterior.DataHoraSaida;
        TipoEncerramento = anterior.TipoEncerramento;
        MotivoEncerramentoExcepcional = anterior.MotivoEncerramentoExcepcional;
        ObservacaoEncerramentoExcepcional = anterior.ObservacaoEncerramentoExcepcional;
        DataHoraRegularizacao = anterior.DataHoraRegularizacao;
        AtualizadoPorId = anterior.AtualizadoPorId;
        EncerradoPorId = anterior.EncerradoPorId;
        Status = StatusRegistroAcesso.Encerrado;
        DataAlteracao = DateTime.UtcNow;
    }

    public void MarcarComoPendente(int atualizadoPorId)
    {
        ArgumentOutOfRangeException.ThrowIfNegativeOrZero(atualizadoPorId);

        AtualizadoPorId = atualizadoPorId;
        Status = StatusRegistroAcesso.Pendente;
        DataAlteracao = DateTime.UtcNow;
    }

    public bool CorrigirDados(
        int categoriaAcessoId,
        string objetivo,
        string? observacao,
        int atualizadoPorId,
        DateTime dataAlteracao)
    {
        ArgumentOutOfRangeException.ThrowIfNegativeOrZero(categoriaAcessoId);
        ArgumentOutOfRangeException.ThrowIfNegativeOrZero(atualizadoPorId);
        ArgumentException.ThrowIfNullOrWhiteSpace(objetivo);

        if (dataAlteracao == default || dataAlteracao < DataCriacao)
        {
            throw new ArgumentOutOfRangeException(nameof(dataAlteracao));
        }

        var normalizedObjective = objetivo.Trim();
        var normalizedObservation = string.IsNullOrWhiteSpace(observacao)
            ? null
            : observacao.Trim();
        var changed = CategoriaAcessoId != categoriaAcessoId ||
            Objetivo != normalizedObjective ||
            Observacao != normalizedObservation;

        if (!changed)
        {
            return false;
        }

        CategoriaAcessoId = categoriaAcessoId;
        Objetivo = normalizedObjective;
        Observacao = normalizedObservation;
        AtualizadoPorId = atualizadoPorId;
        DataAlteracao = dataAlteracao;
        return true;
    }
}
