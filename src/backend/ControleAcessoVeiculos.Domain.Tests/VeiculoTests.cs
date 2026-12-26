using ControleAcessoVeiculos.Domain.Entities;

namespace ControleAcessoVeiculos.Domain.Tests;

public class VeiculoTests
{
    [Fact]
    public void Constructor_ShouldRequirePlateOrAlternativeIdentification()
    {
        var exception = Assert.Throws<ArgumentException>(() =>
            new Veiculo(null, "Automóvel", null, false));

        Assert.Contains("placa", exception.Message);
    }

    [Fact]
    public void Constructor_ShouldAllowInstitutionalVehicleWithoutPlate()
    {
        var veiculo = new Veiculo(
            null,
            "Trator",
            "Patrimônio 0001",
            ehInstitucional: true);

        Assert.True(veiculo.EhInstitucional);
        Assert.Equal("PATRIMÔNIO 0001", veiculo.IdentificacaoVeiculo);
    }

    [Theory]
    [InlineData("abc-1d23", "ABC1D23")]
    [InlineData(" ABC 1234 ", "ABC1234")]
    public void Constructor_ShouldNormalizePlate(string input, string expected)
    {
        var veiculo = new Veiculo(input, "Automóvel", null, false);

        Assert.Equal(expected, veiculo.Placa);
    }

    [Fact]
    public void Constructor_ShouldTrimTheOptionalDescription()
    {
        var veiculo = new Veiculo("ABC1D23", " Van ", null, false, " Marca ", " Modelo ", " Branca ", 2020);

        Assert.Equal(
            ("Van", "Marca", "Modelo", "Branca", 2020),
            (veiculo.Tipo, veiculo.Marca, veiculo.Modelo, veiculo.Cor, veiculo.Ano));
    }

    [Fact]
    public void YearAndIdentificationRules_ShouldApplyOnCreationAndUpdate()
    {
        var veiculo = new Veiculo("ABC1D23", null, null, false);

        Assert.Throws<ArgumentOutOfRangeException>(() => new Veiculo("ABC1D23", null, null, false, ano: 0));
        Assert.Throws<ArgumentOutOfRangeException>(() =>
            veiculo.AtualizarDados("ABC1D23", null, null, null, null, null, 0, DateTime.UtcNow));
        Assert.Throws<ArgumentException>(() =>
            veiculo.AtualizarDados(" ", null, null, null, null, null, null, DateTime.UtcNow));
        Assert.Equal("ABC1D23", veiculo.Placa);
    }

    [Fact]
    public void Constructor_ShouldRejectPlateWithoutLettersOrNumbers()
    {
        Assert.Throws<ArgumentException>(() =>
            new Veiculo("---", "Automóvel", null, false));
    }

    [Theory]
    [InlineData("777777")]
    [InlineData("AB12345")]
    [InlineData("ABC12D3")]
    [InlineData("ABC@1234")]
    [InlineData("ABÇ1234")]
    public void Constructor_ShouldRejectUnsupportedBrazilianPlate(string plate)
    {
        Assert.Throws<ArgumentException>(() =>
            new Veiculo(plate, "Automóvel", null, false));
    }

    [Theory]
    [InlineData("abc", "ABC")]
    [InlineData("abc-1d", "ABC1D")]
    [InlineData(" ABC 12 ", "ABC12")]
    public void PlateFilter_ShouldRemainPartial(string input, string expected)
    {
        Assert.Equal(expected, Veiculo.NormalizarFiltroPlaca(input));
    }

    [Theory]
    [InlineData("ABC12345")]
    [InlineData("ABC@1")]
    public void PlateFilter_ShouldRejectInvalidSearchInput(string input)
    {
        Assert.Throws<ArgumentException>(() => Veiculo.NormalizarFiltroPlaca(input));
    }

    [Theory]
    [InlineData(" patrimônio 0001 ", "PATRIMÔNIO 0001")]
    [InlineData("van-02", "VAN-02")]
    public void Constructor_ShouldNormalizeAlternativeIdentification(
        string input,
        string expected)
    {
        var veiculo = new Veiculo(null, "Automóvel", input, true);

        Assert.Equal(expected, veiculo.IdentificacaoVeiculo);
    }

    [Fact]
    public void AtualizarDados_ShouldNormalizeValuesAndTrackServerTime()
    {
        var veiculo = new Veiculo("ABC1234", "Automóvel", "FROTA-01", true);
        var changedAt = veiculo.DataCriacao.AddMinutes(1);

        var changed = veiculo.AtualizarDados(
            " def-5g67 ",
            " Van ",
            " frota-02 ",
            " Marca ",
            " Modelo ",
            " Branco ",
            2026,
            changedAt);

        Assert.True(changed);
        Assert.Equal("DEF5G67", veiculo.Placa);
        Assert.Equal("FROTA-02", veiculo.IdentificacaoVeiculo);
        Assert.Equal("Van", veiculo.Tipo);
        Assert.Equal(changedAt, veiculo.DataAlteracao);
    }

    [Fact]
    public void AtualizarDados_ShouldRemainIdempotentWhenValuesDoNotChange()
    {
        var veiculo = new Veiculo("ABC1234", "Automóvel", "FROTA-01", true);

        var changed = veiculo.AtualizarDados(
            "abc-1234",
            "Automóvel",
            "frota-01",
            null,
            null,
            null,
            null,
            veiculo.DataCriacao.AddMinutes(1));

        Assert.False(changed);
        Assert.Null(veiculo.DataAlteracao);
    }

    [Fact]
    public void DeactivateAndReactivate_ShouldPreserveVehicleAndTrackState()
    {
        var veiculo = new Veiculo("ABC1234", "Automóvel", null, true);
        var deactivatedAt = veiculo.DataCriacao.AddMinutes(1);
        var reactivatedAt = deactivatedAt.AddMinutes(1);

        veiculo.Desativar(deactivatedAt);

        Assert.False(veiculo.Ativo);
        Assert.Throws<InvalidOperationException>(() => veiculo.Desativar(deactivatedAt));

        veiculo.Reativar(reactivatedAt);

        Assert.True(veiculo.Ativo);
        Assert.Equal(reactivatedAt, veiculo.DataAlteracao);
        Assert.Throws<InvalidOperationException>(() => veiculo.Reativar(reactivatedAt));
    }

    [Theory]
    [InlineData(null, " Van ", true, "Van")]
    [InlineData(" ", "Van", true, "Van")]
    [InlineData(null, null, false, null)]
    [InlineData(null, " ", false, null)]
    [InlineData("Automóvel", "Van", false, "Automóvel")]
    public void PreencherTipo_ShouldOnlyFillAnEmptyType(
        string? stored, string? informed, bool expected, string? expectedType)
    {
        var veiculo = new Veiculo("ABC1234", stored, null, false);
        var changedAt = veiculo.DataCriacao.AddMinutes(1);

        Assert.Equal(expected, veiculo.PreencherTipo(informed, changedAt));
        Assert.Equal(expectedType, veiculo.Tipo);
        Assert.Equal(expected ? changedAt : null, veiculo.DataAlteracao);
    }

    [Fact]
    public void TransferirParaFrota_ShouldMoveOnlyAnActiveVisitorVehicle()
    {
        var veiculo = new Veiculo("ABC1234", "Van", null, false);
        var inactive = new Veiculo("DEF1234", "Van", null, false);
        var transferredAt = veiculo.DataCriacao.AddMinutes(1);
        inactive.Desativar(inactive.DataCriacao);

        veiculo.TransferirParaFrota(transferredAt);

        Assert.True(veiculo.EhInstitucional);
        Assert.Equal("ABC1234", veiculo.Placa);
        Assert.Equal(transferredAt, veiculo.DataAlteracao);
        Assert.Throws<InvalidOperationException>(() => veiculo.TransferirParaFrota(transferredAt));
        Assert.Throws<InvalidOperationException>(() =>
            inactive.TransferirParaFrota(inactive.DataCriacao.AddMinutes(1)));
    }

    [Fact]
    public void CorrigirTipo_ShouldReplaceTheTypeOnlyOutsideTheFleet()
    {
        var veiculo = new Veiculo("ABC1234", "Van", null, false);
        var fleet = new Veiculo("DEF1234", "Van", null, true);
        var changedAt = veiculo.DataCriacao.AddMinutes(1);

        veiculo.CorrigirTipo(" Automóvel ", changedAt);

        Assert.Equal("Automóvel", veiculo.Tipo);
        Assert.Equal(changedAt, veiculo.DataAlteracao);
        Assert.Throws<ArgumentException>(() => veiculo.CorrigirTipo(" ", changedAt));
        Assert.Throws<InvalidOperationException>(() =>
            fleet.CorrigirTipo("Automóvel", fleet.DataCriacao.AddMinutes(1)));
    }

    [Fact]
    public void Changes_ShouldRejectTimestampBeforeCreation()
    {
        var veiculo = new Veiculo("ABC1234", "Automóvel", null, true);

        Assert.Throws<ArgumentOutOfRangeException>(() =>
            veiculo.Desativar(veiculo.DataCriacao.AddTicks(-1)));
    }
}
