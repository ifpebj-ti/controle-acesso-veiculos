namespace ControleAcessoVeiculos.Domain.Entities;

public sealed record QuilometragemViagem
{
    public QuilometragemViagem(int saida, int? retorno)
    {
        ArgumentOutOfRangeException.ThrowIfNegative(saida);
        if (retorno < saida)
        {
            throw new ArgumentException(
                "A quilometragem de retorno não pode ser inferior à de saída.",
                nameof(retorno));
        }

        Saida = saida;
        Retorno = retorno;
    }

    public int Saida { get; }
    public int? Retorno { get; }
}
