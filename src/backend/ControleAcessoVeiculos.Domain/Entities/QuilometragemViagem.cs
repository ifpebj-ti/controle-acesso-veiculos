namespace ControleAcessoVeiculos.Domain.Entities;

public sealed record QuilometragemViagem
{
    public QuilometragemViagem(int saida, int? retorno)
    {
        ArgumentOutOfRangeException.ThrowIfNegative(saida);
        if (retorno < 0)
        {
            throw new ArgumentOutOfRangeException(nameof(retorno));
        }

        Saida = saida;
        Retorno = retorno;
    }

    public int Saida { get; }
    public int? Retorno { get; }

    // A mistyped departure can leave the real return below it until someone reviews it.
    public bool EmRevisao => Retorno < Saida;
}
