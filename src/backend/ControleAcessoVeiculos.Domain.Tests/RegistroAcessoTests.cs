using ControleAcessoVeiculos.Domain.Entities;
using ControleAcessoVeiculos.Domain.Enums;

namespace ControleAcessoVeiculos.Domain.Tests;

public class RegistroAcessoTests
{
    private static readonly DateTime Entrada =
        new(2026, 8, 26, 12, 0, 0, DateTimeKind.Utc);

    [Theory]
    [InlineData(false)]
    [InlineData(true)]
    public void Correction_ShouldPreserveTheClosureAuthor(bool exceptional)
    {
        var record = CreateRegistro();
        if (exceptional)
            record.RegistrarEncerramentoExcepcional(MotivoEncerramentoExcepcional.Outro,
                "Closure confirmed after the event.", null, Entrada.AddHours(2), 2);
        else
            record.RegistrarSaida(Entrada.AddHours(2), 2);

        Assert.True(record.CorrigirDados(3, "Corrected objective", null, 4, record.DataCriacao.AddDays(1)));
        Assert.Equal(2, record.EncerradoPorId);
        Assert.Equal(4, record.AtualizadoPorId);
    }

    [Fact]
    public void ExitDeadline_ShouldCountFromTheEntryAndNeverCloseTheAccess()
    {
        var record = new RegistroAcesso(1, 2, 3, Entrada.AddTicks(12_345_678), "Embarque", 4);
        Assert.Null(record.PrazoSaida);

        record.DefinirPrazoSaida(10);

        Assert.Equal(Entrada.AddMilliseconds(1_234).AddMinutes(10), record.PrazoSaida);
        Assert.Equal(DateTimeKind.Utc, record.PrazoSaida!.Value.Kind);
        Assert.Equal(StatusRegistroAcesso.Aberto, record.Status);
        Assert.Throws<InvalidOperationException>(() => record.DefinirPrazoSaida(5));
    }

    [Theory]
    [InlineData(4, 15)]
    [InlineData(10, 15)]
    [InlineData(25, 30)]
    public void Extension_ShouldCountFromTheLaterOfNowAndTheDeadline(int nowMinute, int expectedMinute)
    {
        var record = CreateRegistro();
        record.DefinirPrazoSaida(10);

        record.ProrrogarPrazoSaida(5, Entrada.AddMinutes(nowMinute), 8);

        Assert.Equal(Entrada.AddMinutes(expectedMinute), record.PrazoSaida);
        Assert.Equal(8, record.AtualizadoPorId);
        Assert.Equal(StatusRegistroAcesso.Aberto, record.Status);
    }

    [Fact]
    public void ExitDeadline_ShouldRefuseInvalidMinutesAndStates()
    {
        var record = CreateRegistro();
        Assert.Throws<ArgumentOutOfRangeException>(() => record.DefinirPrazoSaida(0));
        Assert.Throws<ArgumentOutOfRangeException>(() => record.DefinirPrazoSaida(121));
        Assert.Throws<InvalidOperationException>(() => record.ProrrogarPrazoSaida(5, Entrada, 8));
        record.DefinirPrazoSaida(120);
        Assert.Throws<ArgumentOutOfRangeException>(() => record.ProrrogarPrazoSaida(0, Entrada, 8));
        Assert.Throws<ArgumentOutOfRangeException>(() => record.ProrrogarPrazoSaida(121, Entrada, 8));
        Assert.Throws<ArgumentOutOfRangeException>(() => record.ProrrogarPrazoSaida(5, Entrada, 0));

        record.RegistrarSaida(Entrada.AddHours(3), 8);
        Assert.Equal(TipoEncerramentoAcesso.Regular, record.TipoEncerramento);
        Assert.Throws<InvalidOperationException>(() => record.ProrrogarPrazoSaida(5, Entrada, 8));
        var closed = CreateRegistro();
        closed.RegistrarSaida(Entrada.AddHours(1), 8);
        Assert.Throws<InvalidOperationException>(() => closed.DefinirPrazoSaida(5));
    }

    [Fact]
    public void Correction_ShouldKeepTheExitDeadline()
    {
        var record = CreateRegistro();
        record.DefinirPrazoSaida(10);

        Assert.True(record.CorrigirDados(9, "Outro objetivo", null, 4, record.DataCriacao.AddDays(1)));

        Assert.Equal(Entrada.AddMinutes(10), record.PrazoSaida);
    }

    [Fact]
    public void RepeatedClosure_ShouldKeepTheFactsAndRefuseAnImpossibleOrder()
    {
        var closed = CreateRegistro();
        Assert.Throws<InvalidOperationException>(() => CreateRegistro().RepetirEncerramento(closed));
        closed.RegistrarEncerramentoExcepcional(MotivoEncerramentoExcepcional.Outro,
            "Closure confirmed after the event.", null, Entrada.AddHours(2), 7);

        var repeated = CreateRegistro();
        repeated.RepetirEncerramento(closed);

        Assert.Equal(StatusRegistroAcesso.Encerrado, repeated.Status);
        Assert.Null(repeated.DataHoraSaida);
        Assert.Equal(Entrada.AddHours(2), repeated.DataHoraRegularizacao);
        Assert.Equal(Entrada.AddHours(2), repeated.DataHoraFimPermanencia);
        Assert.Equal(7, repeated.EncerradoPorId);
        Assert.Throws<InvalidOperationException>(() => repeated.RepetirEncerramento(closed));
        var later = new RegistroAcesso(1, 2, 3, Entrada.AddHours(3), "Later entry", 4);
        Assert.Throws<ArgumentException>(() => later.RepetirEncerramento(closed));
    }

    [Fact]
    public void Constructor_ShouldAssociateOptionalEventVehicleRule()
    {
        var record = new RegistroAcesso(
            1,
            2,
            3,
            Entrada,
            "Evento acadêmico",
            4,
            autorizacaoVeiculoEventoId: 5);

        Assert.Equal(5, record.AutorizacaoVeiculoEventoId);
        Assert.Throws<ArgumentOutOfRangeException>(() => new RegistroAcesso(
            1,
            2,
            3,
            Entrada,
            "Evento acadêmico",
            4,
            autorizacaoVeiculoEventoId: 0));
    }

    [Fact]
    public void Constructor_ShouldCreateOpenAccessRecord()
    {
        var registro = CreateRegistro();

        Assert.Equal(StatusRegistroAcesso.Aberto, registro.Status);
        Assert.Equal("Visita técnica", registro.Objetivo);
        Assert.Null(registro.DataHoraSaida);
    }

    [Fact]
    public void RegistrarSaida_ShouldCloseAccessRecord()
    {
        var registro = CreateRegistro();
        var saida = Entrada.AddHours(2);

        registro.RegistrarSaida(saida, atualizadoPorId: 2);

        Assert.Equal(StatusRegistroAcesso.Encerrado, registro.Status);
        Assert.Equal(saida, registro.DataHoraSaida);
        Assert.Equal(2, registro.AtualizadoPorId);
    }

    [Fact]
    public void RegistrarSaida_ShouldRejectTimeBeforeEntry()
    {
        var registro = CreateRegistro();

        Assert.Throws<ArgumentException>(() =>
            registro.RegistrarSaida(Entrada.AddMinutes(-1), atualizadoPorId: 2));
    }

    [Fact]
    public void RegistrarSaida_ShouldRejectAlreadyClosedRecord()
    {
        var registro = CreateRegistro();
        registro.RegistrarSaida(Entrada.AddHours(1), atualizadoPorId: 2);

        Assert.Throws<InvalidOperationException>(() =>
            registro.RegistrarSaida(Entrada.AddHours(2), atualizadoPorId: 2));
    }

    [Fact]
    public void RegistrarEncerramentoExcepcional_ShouldPreserveUnknownExitTime()
    {
        var registro = CreateRegistro();
        var regularizedAt = Entrada.AddHours(3);

        registro.RegistrarEncerramentoExcepcional(
            MotivoEncerramentoExcepcional.RegistroDeSaidaOmitido,
            "Saída confirmada posteriormente pelo responsável.",
            dataHoraSaidaObservada: null,
            regularizedAt,
            atualizadoPorId: 2);

        Assert.Equal(StatusRegistroAcesso.Encerrado, registro.Status);
        Assert.Equal(TipoEncerramentoAcesso.Excepcional, registro.TipoEncerramento);
        Assert.Equal(
            MotivoEncerramentoExcepcional.RegistroDeSaidaOmitido,
            registro.MotivoEncerramentoExcepcional);
        Assert.Null(registro.DataHoraSaida);
        Assert.Equal(regularizedAt, registro.DataHoraRegularizacao);
        Assert.Equal(2, registro.AtualizadoPorId);
    }

    [Fact]
    public void RegistrarEncerramentoExcepcional_ShouldSeparateTheEndOfTheStayFromTheTyping()
    {
        var registro = CreateRegistro();

        registro.RegistrarEncerramentoExcepcional(
            MotivoEncerramentoExcepcional.RegistroDeSaidaOmitido,
            "Saída fictícia não anotada.",
            dataHoraSaidaObservada: null,
            Entrada.AddHours(1),
            atualizadoPorId: 2,
            registradoEm: Entrada.AddDays(2));

        Assert.Null(registro.DataHoraSaida);
        Assert.Equal(Entrada.AddHours(1), registro.DataHoraFimPermanencia);
        Assert.Equal(Entrada.AddDays(2), registro.DataAlteracao);
    }

    [Fact]
    public void AnteciparLimiteDaSaida_ShouldOnlyShortenAStayWithoutExit()
    {
        var registro = CreateRegistro();
        Assert.Throws<InvalidOperationException>(() =>
            registro.AnteciparLimiteDaSaida(Entrada.AddHours(1), 5, Entrada.AddDays(3)));
        registro.RegistrarEncerramentoExcepcional(MotivoEncerramentoExcepcional.RegistroDeSaidaOmitido,
            "Saída não anotada na folha.", null, Entrada.AddHours(4), atualizadoPorId: 2, registradoEm: Entrada.AddDays(2));

        foreach (var limite in new[] { Entrada, Entrada.AddHours(4), Entrada.AddHours(5) })
            Assert.Throws<ArgumentOutOfRangeException>(() =>
                registro.AnteciparLimiteDaSaida(limite, 5, Entrada.AddDays(3)));
        registro.AnteciparLimiteDaSaida(Entrada.AddHours(1), 5, Entrada.AddDays(3));

        Assert.Null(registro.DataHoraSaida);
        Assert.Equal(Entrada.AddHours(1), registro.DataHoraRegularizacao);
        Assert.Equal((2, 5), (registro.EncerradoPorId, registro.AtualizadoPorId));
        Assert.Equal(Entrada.AddDays(3), registro.DataAlteracao);

        var observada = CreateRegistro();
        observada.RegistrarEncerramentoExcepcional(MotivoEncerramentoExcepcional.RegistroDeSaidaOmitido,
            "Saída vista depois.", Entrada.AddHours(2), Entrada.AddHours(4), atualizadoPorId: 2);
        Assert.Throws<InvalidOperationException>(() =>
            observada.AnteciparLimiteDaSaida(Entrada.AddHours(1), 5, Entrada.AddDays(3)));
    }

    [Fact]
    public void RegistrarEncerramentoExcepcional_ShouldValidateObservedTimeAndState()
    {
        var registro = CreateRegistro();
        var regularizedAt = Entrada.AddHours(3);

        Assert.Throws<ArgumentOutOfRangeException>(() =>
            registro.RegistrarEncerramentoExcepcional(
                MotivoEncerramentoExcepcional.Outro,
                "Justificativa válida para o encerramento.",
                Entrada.AddMinutes(-1),
                regularizedAt,
                atualizadoPorId: 2));

        registro.RegistrarEncerramentoExcepcional(
            MotivoEncerramentoExcepcional.Outro,
            "Justificativa válida para o encerramento.",
            Entrada.AddHours(1),
            regularizedAt,
            atualizadoPorId: 2);

        Assert.Throws<InvalidOperationException>(() =>
            registro.RegistrarEncerramentoExcepcional(
                MotivoEncerramentoExcepcional.Outro,
                "Nova tentativa não permitida.",
                null,
                regularizedAt.AddHours(1),
                atualizadoPorId: 2));
    }

    [Fact]
    public void CorrigirDados_ShouldUpdateOnlyCorrectableFields()
    {
        var registro = CreateRegistro();
        var originalVehicleId = registro.VeiculoId;
        var originalPersonId = registro.PessoaId;
        var originalEntryAt = registro.DataHoraEntrada;
        var changedAt = DateTime.UtcNow.AddMinutes(1);

        var changed = registro.CorrigirDados(
            categoriaAcessoId: 2,
            objetivo: "  Entrega autorizada  ",
            observacao: "  Conferido pelo vigilante  ",
            atualizadoPorId: 3,
            dataAlteracao: changedAt);

        Assert.True(changed);
        Assert.Equal(2, registro.CategoriaAcessoId);
        Assert.Equal("Entrega autorizada", registro.Objetivo);
        Assert.Equal("Conferido pelo vigilante", registro.Observacao);
        Assert.Equal(3, registro.AtualizadoPorId);
        Assert.Equal(changedAt, registro.DataAlteracao);
        Assert.Equal(originalVehicleId, registro.VeiculoId);
        Assert.Equal(originalPersonId, registro.PessoaId);
        Assert.Equal(originalEntryAt, registro.DataHoraEntrada);
        Assert.Equal(StatusRegistroAcesso.Aberto, registro.Status);
    }

    [Fact]
    public void CorrigirDados_ShouldNotChangeMetadataWhenValuesAreEqual()
    {
        var registro = CreateRegistro();

        var changed = registro.CorrigirDados(
            registro.CategoriaAcessoId,
            " Visita técnica ",
            observacao: null,
            atualizadoPorId: 3,
            dataAlteracao: DateTime.UtcNow.AddMinutes(1));

        Assert.False(changed);
        Assert.Null(registro.AtualizadoPorId);
        Assert.Null(registro.DataAlteracao);
    }

    [Fact]
    public void CorrigirDados_ShouldRejectInvalidArguments()
    {
        var registro = CreateRegistro();

        Assert.Throws<ArgumentOutOfRangeException>(() => registro.CorrigirDados(
            0, "Objetivo", null, 2, DateTime.UtcNow));
        Assert.Throws<ArgumentException>(() => registro.CorrigirDados(
            1, " ", null, 2, DateTime.UtcNow));
        Assert.Throws<ArgumentOutOfRangeException>(() => registro.CorrigirDados(
            1, "Objetivo", null, 0, DateTime.UtcNow));
        Assert.Throws<ArgumentOutOfRangeException>(() => registro.CorrigirDados(
            1, "Objetivo", null, 2, default));
    }

    private static RegistroAcesso CreateRegistro() =>
        new(
            veiculoId: 1,
            pessoaId: 1,
            categoriaAcessoId: 1,
            dataHoraEntrada: Entrada,
            objetivo: "Visita técnica",
            criadoPorId: 1);
}
