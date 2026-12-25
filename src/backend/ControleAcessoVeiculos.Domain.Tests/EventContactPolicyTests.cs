using ControleAcessoVeiculos.Domain.Entities;
using ControleAcessoVeiculos.Domain.Enums;
using ControleAcessoVeiculos.Domain.Policies;

namespace ControleAcessoVeiculos.Domain.Tests;

public sealed class EventContactPolicyTests
{
    [Theory]
    [InlineData("(81) 99999-0000", "+5581999990000")]
    [InlineData("81 3726.1234", "+558137261234")]
    [InlineData("+55 81 99999-0000", "+5581999990000")]
    [InlineData("(+55) 81 99999-0000", "+5581999990000")]
    [InlineData("5581999990000", "+5581999990000")]
    [InlineData("558137261234", "+558137261234")]
    [InlineData("081 99999-0000", "+5581999990000")]
    [InlineData("081 3726-1234", "+558137261234")]
    [InlineData("55 99999-0000", "+5555999990000")]
    public void NormalizePhone_ShouldStoreOneFormat(string value, string expected) =>
        Assert.Equal(expected, EventContactPolicy.NormalizePhone(value));

    [Theory]
    [InlineData(null)]
    [InlineData("")]
    [InlineData("3726-1234")]
    [InlineData("81 9999-0000")]
    [InlineData("(01) 99999-0000")]
    [InlineData("+1 212 555 0100")]
    [InlineData("+55 81 99999-000")]
    [InlineData("81 99999-0000 ramal 2")]
    [InlineData("81+99999-0000")]
    [InlineData("contato@example.test")]
    public void NormalizePhone_ShouldRejectOtherValues(string? value) =>
        Assert.Null(EventContactPolicy.NormalizePhone(value));

    [Theory]
    [InlineData("+5581999990000", true)]
    [InlineData("+558137261234", true)]
    [InlineData("+5581999990000\n", false)]
    [InlineData("+5581999990000 ", false)]
    [InlineData("+55819999900001", false)]
    [InlineData("+558199999000", false)]
    [InlineData("+558169999000", false)]
    [InlineData("+558137", false)]
    [InlineData("+5581", false)]
    [InlineData("+5580999990000", false)]
    [InlineData("+5501999990000", false)]
    [InlineData("+5481999990000", false)]
    [InlineData("5581999990000", false)]
    [InlineData("+", false)]
    [InlineData("", false)]
    public void IsStoredPhone_ShouldAcceptOnlyTheStoredFormat(string value, bool expected) =>
        Assert.Equal(expected, EventContactPolicy.IsStoredPhone(value));

    [Theory]
    [InlineData("(")]
    [InlineData("(+")]
    [InlineData("+")]
    [InlineData("81 99999-0000\t1")]
    [InlineData("0")]
    public void NormalizePhone_ShouldRejectIncompleteOrMalformedInput(string value) =>
        Assert.Null(EventContactPolicy.NormalizePhone(value));

    [Fact]
    public void DefineContact_ShouldRejectAnEmailLongerThanTheColumn()
    {
        var email = new string('a', EventContactPolicy.MaximumEmailLength) + "@example.test";

        Assert.False(EventContactPolicy.IsEmail(email));
        Assert.Throws<ArgumentOutOfRangeException>(() => CreateEvent().DefinirContato(email, null));
    }

    [Fact]
    public void DefineContact_ShouldKeepTheSingleContactForOlderClients()
    {
        var entity = CreateEvent();

        Assert.True(entity.DefinirContato(null, "+5581999990000"));
        Assert.Equal("+5581999990000", entity.ContatoResponsavel);
        Assert.True(entity.DefinirContato("evento@example.test", "+5581999990000"));
        Assert.Equal("evento@example.test", entity.ContatoResponsavel);
        Assert.False(entity.DefinirContato("evento@example.test", "+5581999990000"));
    }

    [Theory]
    [InlineData("novo@example.test", "novo@example.test", null)]
    [InlineData("(81) 98888-7777", null, "+5581988887777")]
    [InlineData("3726-1234", null, null)]
    [InlineData(null, null, null)]
    [InlineData("evento@example.test", "evento@example.test", "+5581999990000")]
    public void CurrentContact_ShouldFollowTheSingleContactWrittenByThePreviousVersion(
        string? contact,
        string? expectedEmail,
        string? expectedPhone)
    {
        var entity = CreateEvent();
        entity.DefinirContato("evento@example.test", "+5581999990000");

        // The previous version only knows this argument.
        entity.Atualizar(entity.Nome, entity.Responsavel, contact, entity.Inicio, entity.Fim, entity.LocalArea,
            entity.PermitePernoite, entity.LocalEstacionamento, entity.Observacao, 1, entity.DataCriacao);

        Assert.Equal((expectedEmail, expectedPhone), entity.ObterContato());
    }

    [Theory]
    [InlineData(null, null)]
    [InlineData(" ", null)]
    [InlineData(null, "81999990000")]
    public void DefineContact_ShouldRejectMissingOrUnnormalizedValues(string? email, string? phone) =>
        Assert.ThrowsAny<ArgumentException>(() => CreateEvent().DefinirContato(email, phone));

    [Fact]
    public void ChangeRule_ShouldKeepPlateAndTypeIdentity()
    {
        var byType = new AutorizacaoVeiculoEvento(1, "VAN", 2);
        var byPlate = new AutorizacaoVeiculoEvento(1, "VAN", 1, "ABC1D23");

        Assert.True(byType.Alterar("VAN", 5));
        Assert.False(byType.Alterar("VAN", 5));
        Assert.Throws<InvalidOperationException>(() => byType.Alterar("CARRO", 5));
        Assert.True(byPlate.Alterar("CARRO", 1));
        Assert.Throws<ArgumentException>(() => byPlate.Alterar("CARRO", 2));
    }

    private static EventoAcesso CreateEvent()
    {
        var start = new DateTime(2026, 12, 25, 12, 0, 0, DateTimeKind.Utc);
        return new("Evento fictício", "Responsável fictício", null, start, start.AddHours(2),
            "Área fictícia", false, LocalEstacionamentoEvento.Interno, null, 1, start);
    }
}
