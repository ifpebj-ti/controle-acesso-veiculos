namespace ControleAcessoVeiculos.Domain.Entities;

/// <summary>
/// Pedido aceito de autorização de motorista. Fica fora do motorista porque o mesmo cadastro pode ser
/// criado por um pedido e reativado por outros, e cada chave precisa continuar reconhecida.
/// </summary>
public class ChaveAutorizacaoMotorista
{
    private ChaveAutorizacaoMotorista()
    {
    }

    public ChaveAutorizacaoMotorista(
        int autorId,
        Guid chaveRequisicao,
        string assinaturaRequisicao,
        int motoristaInstitucionalId,
        DateTime registradaEmUtc)
    {
        ArgumentOutOfRangeException.ThrowIfNegativeOrZero(autorId);
        ArgumentOutOfRangeException.ThrowIfNegativeOrZero(motoristaInstitucionalId);
        ArgumentException.ThrowIfNullOrWhiteSpace(assinaturaRequisicao);
        if (chaveRequisicao == Guid.Empty)
        {
            throw new ArgumentException("A chave da requisição não pode ser vazia.", nameof(chaveRequisicao));
        }

        if (registradaEmUtc == default)
        {
            throw new ArgumentOutOfRangeException(nameof(registradaEmUtc));
        }

        AutorId = autorId;
        ChaveRequisicao = chaveRequisicao;
        AssinaturaRequisicao = assinaturaRequisicao;
        MotoristaInstitucionalId = motoristaInstitucionalId;
        RegistradaEmUtc = registradaEmUtc;
    }

    public int AutorId { get; private set; }
    public Guid ChaveRequisicao { get; private set; }
    public string AssinaturaRequisicao { get; private set; } = null!;
    public int MotoristaInstitucionalId { get; private set; }
    public DateTime RegistradaEmUtc { get; private set; }
}
