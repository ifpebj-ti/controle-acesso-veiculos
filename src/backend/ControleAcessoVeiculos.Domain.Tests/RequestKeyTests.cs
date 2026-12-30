using ControleAcessoVeiculos.Domain.Entities;
using ControleAcessoVeiculos.Domain.Enums;

namespace ControleAcessoVeiculos.Domain.Tests;

public sealed class RequestKeyTests
{
    private static readonly DateTime CreatedAtUtc = new(2026, 12, 29, 10, 0, 0, DateTimeKind.Utc);

    [Fact]
    public void Event_ShouldKeepTheKeyAndTheSignatureOfItsCreation()
    {
        var entity = new EventoAcesso("Evento fictício", "Responsável fictício", null, CreatedAtUtc,
            CreatedAtUtc.AddDays(1), "Área fictícia", false, LocalEstacionamentoEvento.Interno, null, 7, CreatedAtUtc);

        AssertKeyRules(entity.IdentificarRequisicao, () => (entity.ChaveRequisicao, entity.AssinaturaRequisicao));
    }

    [Fact]
    public void DriverKey_ShouldKeepTheAcceptedRequestAndRefuseIncompleteData()
    {
        var key = Guid.NewGuid();
        var entity = new ChaveAutorizacaoMotorista(7, key, "assinatura", 10, CreatedAtUtc);

        Assert.Equal((7, key, "assinatura", 10, CreatedAtUtc), (entity.AutorId, entity.ChaveRequisicao,
            entity.AssinaturaRequisicao, entity.MotoristaInstitucionalId, entity.RegistradaEmUtc));
        Assert.Throws<ArgumentOutOfRangeException>(() => new ChaveAutorizacaoMotorista(0, key, "assinatura", 10, CreatedAtUtc));
        Assert.Throws<ArgumentException>(() => new ChaveAutorizacaoMotorista(7, Guid.Empty, "assinatura", 10, CreatedAtUtc));
        Assert.Throws<ArgumentException>(() => new ChaveAutorizacaoMotorista(7, key, " ", 10, CreatedAtUtc));
        Assert.Throws<ArgumentOutOfRangeException>(() => new ChaveAutorizacaoMotorista(7, key, "assinatura", 0, CreatedAtUtc));
        Assert.Throws<ArgumentOutOfRangeException>(() => new ChaveAutorizacaoMotorista(7, key, "assinatura", 10, default));
    }

    [Fact]
    public void Person_ShouldKeepTheKeyAndTheSignatureOfThePreRegistration()
    {
        var entity = new Pessoa("Pessoa Fictícia");

        AssertKeyRules(entity.IdentificarRequisicao, () => (entity.ChaveRequisicao, entity.AssinaturaRequisicao));
    }

    private static void AssertKeyRules(Action<Guid, string> identify, Func<(Guid? Key, string? Signature)> read)
    {
        Assert.Equal((null, null), read());
        Assert.Throws<ArgumentException>(() => identify(Guid.Empty, "assinatura"));
        Assert.Throws<ArgumentException>(() => identify(Guid.NewGuid(), " "));
        Assert.Equal((null, null), read());

        var key = Guid.NewGuid();
        identify(key, "assinatura");
        Assert.Equal((key, "assinatura"), read());
    }
}
