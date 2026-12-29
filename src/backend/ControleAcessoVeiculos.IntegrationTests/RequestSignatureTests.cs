using ControleAcessoVeiculos.Application.AccessRecords;
using ControleAcessoVeiculos.Application.CampusDrivers;
using ControleAcessoVeiculos.Application.Contingency;
using ControleAcessoVeiculos.Application.EventAuthorizations;
using ControleAcessoVeiculos.Application.InstitutionalDrivers;
using ControleAcessoVeiculos.Domain.Enums;
using ControleAcessoVeiculos.Infrastructure.Data;

namespace ControleAcessoVeiculos.IntegrationTests;

/// <summary>
/// The signature is stored, so a new, renamed or reordered field would refuse the repetition of a
/// request that was already accepted. If a value here changes, do not just copy the new one: leave
/// the field out of the signature while it has its default, as ExitNotRecorded does.
/// </summary>
public sealed class RequestSignatureTests
{
    private static readonly Guid Key = new("11111111-1111-4111-8111-111111111111");
    private static readonly DateTime At = new(2026, 12, 29, 10, 0, 0, DateTimeKind.Utc);

    [Fact]
    public void EventKeepsItsSignature() => Assert.Equal(
        "c8274d701717b353f9feef4665447390110cdef9bf0052756b78441110a35cd8",
        RequestSignature.Compute(new EventAuthorizationData("Evento fictício", "Responsável fictício", null,
            "evento@example.test", "81900000000", At, At.AddHours(4), "Área fictícia", false,
            LocalEstacionamentoEvento.Interno, "Observação fictícia", [new("Ônibus", 2, null)], RequestKey: Key)));

    [Fact]
    public void FleetDriverKeepsItsSignature() => Assert.Equal(
        "84dc871f713572b3ade41ab5bcb2e17f2cb6ae8e8656cb0bf2cfc518144218ea",
        RequestSignature.Compute(new InstitutionalDriverData("Motorista fictício", "TESTE", "0001", true, Key)));

    [Fact]
    public void CampusDriverKeepsItsSignature() => Assert.Equal(
        "ac387d34f5d087863dcb4e9dac6b7b365b64d5d7d56ff0fe0c286d7c06d9c7f2",
        RequestSignature.Compute(new RegisterCampusDriverCommand("Condutor fictício", "Estudante",
            new DateOnly(1990, 1, 2), true, "TST0A00", "Automóvel", true, Key)));

    // Computed with the code of 4ae7f8f3, before the signature was shared: lines are already stored with it.
    [Theory]
    [InlineData(false, "5fe554fe1f2ceb432c62236b20518e5ad13726828aac386c4f73373da522ab62")]
    [InlineData(true, "c90494254c9468f616e478deccf19a65fde1132a5ef67337e15cbbb29f55d644")]
    public void PaperLineKeepsTheSignatureOfTheStoredLines(bool exitNotRecorded, string expected) => Assert.Equal(
        expected,
        RequestSignature.Compute(new PaperImportData(Key, new("22222222-2222-4222-8222-222222222222"), 3,
            "Folha fictícia", At, exitNotRecorded ? null : At.AddHours(1), "Justificativa fictícia",
            new("Visitante fictício", "TST0A00", "Visita fictícia", "Visitante", "TESTE", "0002", "Automóvel",
                "Marca", "Modelo", "Branco", 2020, null, null, null, null))
        { ExitNotRecorded = exitNotRecorded }));
}
