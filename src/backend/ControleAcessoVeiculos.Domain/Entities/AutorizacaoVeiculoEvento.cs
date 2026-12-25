namespace ControleAcessoVeiculos.Domain.Entities;

public class AutorizacaoVeiculoEvento
{
    private AutorizacaoVeiculoEvento()
    {
    }

    public AutorizacaoVeiculoEvento(
        int eventoAcessoId,
        string tipoVeiculo,
        int quantidade,
        string? placa = null)
    {
        ArgumentOutOfRangeException.ThrowIfNegativeOrZero(eventoAcessoId);

        if (placa?.Length > 10)
        {
            throw new ArgumentOutOfRangeException(nameof(placa));
        }

        Validar(tipoVeiculo, quantidade, placa);

        EventoAcessoId = eventoAcessoId;
        TipoVeiculo = tipoVeiculo;
        Quantidade = quantidade;
        Placa = placa;
    }

    public int Id { get; private set; }
    public int EventoAcessoId { get; private set; }
    public string TipoVeiculo { get; private set; } = null!;
    public int Quantidade { get; private set; }
    public string? Placa { get; private set; }

    public bool Alterar(string tipoVeiculo, int quantidade)
    {
        Validar(tipoVeiculo, quantidade, Placa);

        if (Placa is null && TipoVeiculo != tipoVeiculo)
        {
            throw new InvalidOperationException("O tipo identifica a regra sem placa e não pode ser trocado.");
        }

        if (TipoVeiculo == tipoVeiculo && Quantidade == quantidade)
        {
            return false;
        }

        TipoVeiculo = tipoVeiculo;
        Quantidade = quantidade;
        return true;
    }

    private static void Validar(string tipoVeiculo, int quantidade, string? placa)
    {
        ArgumentException.ThrowIfNullOrWhiteSpace(tipoVeiculo);
        ArgumentOutOfRangeException.ThrowIfNegativeOrZero(quantidade);

        if (tipoVeiculo.Length > 50)
        {
            throw new ArgumentOutOfRangeException(nameof(tipoVeiculo));
        }

        if (placa is not null && quantidade != 1)
        {
            throw new ArgumentException(
                "Uma autorização vinculada a uma placa deve representar um veículo.",
                nameof(quantidade));
        }
    }
}
