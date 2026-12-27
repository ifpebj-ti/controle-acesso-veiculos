using ControleAcessoVeiculos.Application.AccessRecords;
using ControleAcessoVeiculos.Domain.Enums;

namespace ControleAcessoVeiculos.Application.Tests;

public sealed class VehicleAccessServiceTests
{
    [Theory]
    [InlineData("driverName")]
    [InlineData("objective")]
    [InlineData("documentType")]
    [InlineData("documentNumber")]
    [InlineData("vehicleType")]
    [InlineData("brand")]
    [InlineData("model")]
    [InlineData("color")]
    [InlineData("observation")]
    public async Task EntryRejectsNullCharactersBeforePersistence(string field)
    {
        var store = new FakeVehicleAccessStore();
        var service = CreateService(store);
        var command = new RegisterVehicleEntryCommand("QA driver", "ABC1D23", "Visita", AccessCategoryNames.Visitor);
        command = field switch
        {
            "driverName" => command with { DriverName = "QA\0driver" },
            "objective" => command with { Objective = "QA\0objective" },
            "documentType" => command with { DocumentType = "CPF\0", DocumentNumber = "12345678900" },
            "documentNumber" => command with { DocumentType = "CPF", DocumentNumber = "123\0" },
            "vehicleType" => command with { VehicleType = "Moto\0" },
            "brand" => command with { Brand = "QA\0" },
            "model" => command with { Model = "QA\0" },
            "color" => command with { Color = "QA\0" },
            _ => command with { Observation = "QA\0note" }
        };
        var result = await service.RegisterEntryAsync(command, 7, cancellationToken: TestContext.Current.CancellationToken);
        Assert.Equal(RegisterVehicleEntryStatus.Invalid, result.Status);
        Assert.Contains(field.StartsWith("document", StringComparison.Ordinal) ? "document" : field, result.Errors.Keys);
        Assert.Equal(0, store.RegisterCalls);
    }

    [Theory]
    // A client that does not send the field keeps the old warning of the motorcycle taxi.
    [InlineData(AccessCategoryNames.MotorcycleTaxi, false, null, 10)]
    [InlineData("mototáxi", false, null, 10)]
    [InlineData(AccessCategoryNames.Visitor, false, null, null)]
    [InlineData(AccessCategoryNames.MotorcycleTaxi, true, null, null)]
    [InlineData(AccessCategoryNames.MotorcycleTaxi, true, 5, 5)]
    [InlineData(AccessCategoryNames.Visitor, true, 1, 1)]
    [InlineData(AccessCategoryNames.Visitor, true, 120, 120)]
    public async Task EntryChoosesTheExitDeadline(string category, bool informed, int? minutes, int? expected)
    {
        var store = new FakeVehicleAccessStore();

        var result = await CreateService(store).RegisterEntryAsync(
            new("QA driver", "ABC1D23", "Embarque", category), 7,
            informed ? new ExitDeadlineChoice(minutes) : null, TestContext.Current.CancellationToken);

        Assert.Equal(RegisterVehicleEntryStatus.Success, result.Status);
        Assert.Equal(expected, store.LastExitDeadlineMinutes);
    }

    [Theory]
    [InlineData(0)]
    [InlineData(-1)]
    [InlineData(121)]
    [InlineData(int.MaxValue)]
    public async Task ExitDeadlineOutsideTheLimitsIsRefused(int minutes)
    {
        var store = new FakeVehicleAccessStore();
        var service = CreateService(store);

        var entry = await service.RegisterEntryAsync(
            new("QA driver", "ABC1D23", "Embarque", AccessCategoryNames.Visitor), 7,
            new ExitDeadlineChoice(minutes), TestContext.Current.CancellationToken);
        var extension = await service.ExtendExitDeadlineAsync(
            1, new(minutes, FixedNow), 7, TestContext.Current.CancellationToken);

        Assert.Equal(["exitDeadlineMinutes"], entry.Errors.Keys);
        Assert.Equal(0, store.RegisterCalls);
        Assert.Equal(ExtendExitDeadlineStatus.Invalid, extension.Status);
        Assert.Equal(["minutes"], extension.Errors!.Keys);
        Assert.Null(store.LastExtension);
    }

    [Fact]
    public async Task ExtensionRequiresItsFieldsAndUsesTheServerClock()
    {
        var store = new FakeVehicleAccessStore();
        var service = CreateService(store);
        var ct = TestContext.Current.CancellationToken;

        var empty = await service.ExtendExitDeadlineAsync(1, new(null, null), 7, ct);
        Assert.Equal(["expectedExitDeadlineAtUtc", "minutes"], empty.Errors!.Keys.Order());
        Assert.Equal(ExtendExitDeadlineStatus.NotFound,
            (await service.ExtendExitDeadlineAsync(0, new(5, FixedNow), 7, ct)).Status);
        Assert.Null(store.LastExtension);

        var seen = FixedNow.AddMinutes(2).ToOffset(TimeSpan.FromHours(-3));
        Assert.Equal(ExtendExitDeadlineStatus.Success,
            (await service.ExtendExitDeadlineAsync(1, new(5, seen), 7, ct)).Status);
        Assert.Equal((1, 5, FixedNow.UtcDateTime.AddMinutes(2), 7, FixedNow.UtcDateTime), store.LastExtension);
    }

    [Fact]
    public async Task EntryPreservesUnicodeAndMultilineObservation()
    {
        var store = new FakeVehicleAccessStore();
        var service = CreateService(store);
        const string note = "Observação de teste\nSegunda linha\tcom tabulação";
        var result = await service.RegisterEntryAsync(new("Condutor de teste", "ABC1D23", "Visita", AccessCategoryNames.Visitor,
            Observation: note), 7, cancellationToken: TestContext.Current.CancellationToken);
        Assert.Equal(RegisterVehicleEntryStatus.Success, result.Status);
        Assert.Equal(note, store.LastEntry?.Observation);
    }

    private static VehicleAccessService CreateService(IVehicleAccessStore store) =>
        new(store, new FixedTimeProvider(FixedNow));

    private static readonly DateTimeOffset FixedNow =
        new(2026, 8, 28, 12, 30, 0, TimeSpan.Zero);

    [Fact]
    public async Task RegisterEntryAsync_ShouldValidateBeforeCallingStore()
    {
        var store = new FakeVehicleAccessStore();
        var service = CreateService(store);

        var result = await service.RegisterEntryAsync(new RegisterVehicleEntryCommand("", "---", "", "Desconhecida"), actorUserId: 7, cancellationToken: TestContext.Current.CancellationToken);

        Assert.Equal(RegisterVehicleEntryStatus.Invalid, result.Status);
        Assert.Contains("driverName", result.Errors.Keys);
        Assert.Contains("plate", result.Errors.Keys);
        Assert.Contains("objective", result.Errors.Keys);
        Assert.Contains("categoryName", result.Errors.Keys);
        Assert.Equal(0, store.RegisterCalls);
    }

    [Fact]
    public async Task RegisterEntryAsync_ShouldNormalizeDataAndUseServerTime()
    {
        var store = new FakeVehicleAccessStore();
        var service = CreateService(store);

        var result = await service.RegisterEntryAsync(new RegisterVehicleEntryCommand(
                "  Condutor de Teste  ",
                "abc-1d23",
                "  Visita técnica  ",
                "visitante",
                " cpf ",
                " 12345678900 ",
                EventAuthorizationId: 12), actorUserId: 7, cancellationToken: TestContext.Current.CancellationToken);

        Assert.Equal(RegisterVehicleEntryStatus.Success, result.Status);
        Assert.Equal(1, store.RegisterCalls);
        Assert.NotNull(store.LastEntry);
        Assert.Equal("Condutor de Teste", store.LastEntry.DriverName);
        Assert.Equal("ABC1D23", store.LastEntry.Plate);
        Assert.Equal("Visitante", store.LastEntry.CategoryName);
        Assert.Equal("CPF", store.LastEntry.DocumentType);
        Assert.Equal(12, store.LastEntry.EventAuthorizationId);
        Assert.Equal(FixedNow.UtcDateTime, store.LastEntryAtUtc);
        Assert.Equal(7, store.LastActorUserId);
    }

    [Fact]
    public async Task RegisterEntryAsync_ShouldRejectNumericOnlyPlate()
    {
        var store = new FakeVehicleAccessStore();
        var service = CreateService(store);

        var result = await service.RegisterEntryAsync(
            new("Condutor", "777777", "Visita", AccessCategoryNames.Visitor),
            7,
            cancellationToken: TestContext.Current.CancellationToken);

        Assert.Equal(RegisterVehicleEntryStatus.Invalid, result.Status);
        Assert.Contains("plate", result.Errors.Keys);
        Assert.Equal(0, store.RegisterCalls);
    }

    [Fact]
    public async Task RegisterEntryAsync_ShouldRejectInvalidEventAuthorizationId()
    {
        var store = new FakeVehicleAccessStore();
        var service = CreateService(store);

        var result = await service.RegisterEntryAsync(new RegisterVehicleEntryCommand(
                "Condutor",
                "ABC1D23",
                "Evento",
                AccessCategoryNames.Event,
                EventAuthorizationId: 0), actorUserId: 7, cancellationToken: TestContext.Current.CancellationToken);

        Assert.Equal(RegisterVehicleEntryStatus.Invalid, result.Status);
        Assert.Contains("eventAuthorizationId", result.Errors.Keys);
        Assert.Equal(0, store.RegisterCalls);
    }

    [Fact]
    public async Task RegisterEntryAsync_ShouldRejectIncompleteCandidateSelection()
    {
        var store = new FakeVehicleAccessStore();
        var service = CreateService(store);

        var result = await service.RegisterEntryAsync(new RegisterVehicleEntryCommand(
                "Condutor",
                "ABC1D23",
                "Visita",
                AccessCategoryNames.Visitor,
                VehicleId: 5), actorUserId: 7, cancellationToken: TestContext.Current.CancellationToken);

        Assert.Equal(RegisterVehicleEntryStatus.Invalid, result.Status);
        Assert.Contains("candidate", result.Errors.Keys);
        Assert.Equal(0, store.RegisterCalls);
    }

    [Theory]
    [InlineData(VehicleAccessStoreRegistrationStatus.EventNotFound)]
    [InlineData(VehicleAccessStoreRegistrationStatus.EventInactive)]
    [InlineData(VehicleAccessStoreRegistrationStatus.EventOutsideWindow)]
    [InlineData(VehicleAccessStoreRegistrationStatus.EventVehicleNotAuthorized)]
    [InlineData(VehicleAccessStoreRegistrationStatus.EventQuotaExceeded)]
    [InlineData(VehicleAccessStoreRegistrationStatus.CandidateUnavailable)]
    [InlineData(VehicleAccessStoreRegistrationStatus.Conflict)]
    public async Task RegisterEntryAsync_ShouldMapStoreConflicts(
        VehicleAccessStoreRegistrationStatus storeStatus)
    {
        var store = new FakeVehicleAccessStore
        {
            NextRegistrationStatus = storeStatus
        };
        var service = CreateService(store);

        var result = await service.RegisterEntryAsync(
            new("Condutor", "ABC1D23", "Visita", AccessCategoryNames.Visitor),
            7,
            cancellationToken: TestContext.Current.CancellationToken);

        Assert.Equal(RegisterVehicleEntryStatus.Conflict, result.Status);
        Assert.Equal(1, store.RegisterCalls);
        Assert.NotEmpty(result.Errors);
    }

    [Fact]
    public async Task RegisterEntryAsync_ShouldGuideReturnWhenVehicleIsInFleetUsage()
    {
        var service = CreateService(new FakeVehicleAccessStore
        {
            NextRegistrationStatus = VehicleAccessStoreRegistrationStatus.VehicleInFleetUsage
        });

        var result = await service.RegisterEntryAsync(
            new("Condutor", "ABC1D23", "Visita", AccessCategoryNames.Visitor),
            7,
            cancellationToken: TestContext.Current.CancellationToken);

        Assert.Equal(RegisterVehicleEntryStatus.Conflict, result.Status);
        var error = Assert.Single(result.Errors);
        Assert.Equal("accessRecord", error.Key);
        Assert.Equal(
            "O veículo está em viagem da frota. Registre o retorno em Utilizações da frota.",
            Assert.Single(error.Value));
    }

    [Fact]
    public async Task RegisterEntryAsync_ShouldNormalizeAllOptionalDataAndCandidate()
    {
        var store = new FakeVehicleAccessStore();
        var service = CreateService(store);

        var result = await service.RegisterEntryAsync(
            new(
                "Condutor",
                "ABC1234",
                "Serviço",
                AccessCategoryNames.ServiceProvider,
                VehicleType: "  Automóvel  ",
                Brand: "  Marca  ",
                Model: "  Modelo  ",
                Color: "  Verde  ",
                Year: FixedNow.Year,
                Observation: "  Observação  ",
                VehicleId: 10,
                PersonId: 20),
            7,
            cancellationToken: TestContext.Current.CancellationToken);

        Assert.Equal(RegisterVehicleEntryStatus.Success, result.Status);
        Assert.Equal("Automóvel", store.LastEntry!.VehicleType);
        Assert.Equal("Marca", store.LastEntry.Brand);
        Assert.Equal("Modelo", store.LastEntry.Model);
        Assert.Equal("Verde", store.LastEntry.Color);
        Assert.Equal("Observação", store.LastEntry.Observation);
        Assert.Equal(10, store.LastEntry.VehicleId);
        Assert.Equal(20, store.LastEntry.PersonId);
    }

    [Fact]
    public async Task RegisterEntryAsync_ShouldRejectInvalidOptionalLimits()
    {
        var store = new FakeVehicleAccessStore();
        var service = CreateService(store);

        var result = await service.RegisterEntryAsync(
            new(
                "Condutor",
                "ABC1234",
                "Visita",
                AccessCategoryNames.Visitor,
                DocumentType: new string('T', 11),
                DocumentNumber: null,
                VehicleType: new string('V', 51),
                Brand: new string('B', 81),
                Model: new string('M', 101),
                Color: new string('C', 41),
                Year: FixedNow.Year + 2,
                Observation: new string('O', 1001),
                VehicleId: 0,
                PersonId: 0),
            7,
            cancellationToken: TestContext.Current.CancellationToken);

        Assert.Equal(RegisterVehicleEntryStatus.Invalid, result.Status);
        Assert.Contains("document", result.Errors.Keys);
        Assert.Contains("vehicleType", result.Errors.Keys);
        Assert.Contains("brand", result.Errors.Keys);
        Assert.Contains("model", result.Errors.Keys);
        Assert.Contains("color", result.Errors.Keys);
        Assert.Contains("year", result.Errors.Keys);
        Assert.Contains("observation", result.Errors.Keys);
        Assert.Contains("candidate", result.Errors.Keys);
        Assert.Equal(0, store.RegisterCalls);
    }

    [Fact]
    public async Task SearchHistoryAsync_ShouldUseDefaultsAndNormalizeFilters()
    {
        var store = new FakeVehicleAccessStore();
        var service = CreateService(store);

        var result = await service.SearchHistoryAsync(new(
            Plate: "abc-1d23",
            DriverName: "  Condutor  ",
            CategoryName: "visitante",
            Status: "encerrado"), TestContext.Current.CancellationToken);

        Assert.Equal(SearchVehicleAccessesStatus.Success, result.Status);
        Assert.NotNull(store.LastSearchCriteria);
        Assert.Equal("ABC1D23", store.LastSearchCriteria.Plate);
        Assert.Equal("Condutor", store.LastSearchCriteria.DriverName);
        Assert.Equal(AccessCategoryNames.Visitor, store.LastSearchCriteria.CategoryName);
        Assert.Equal(StatusRegistroAcesso.Encerrado,
            store.LastSearchCriteria.Status);
        Assert.Equal(FixedNow.AddDays(-30).UtcDateTime, store.LastSearchCriteria.FromUtc);
        Assert.Equal(FixedNow.UtcDateTime, store.LastSearchCriteria.ToUtc);
        Assert.Equal(1, store.LastSearchCriteria.Page);
        Assert.Equal(25, store.LastSearchCriteria.PageSize);
    }

    [Fact]
    public async Task SearchHistoryAsync_ShouldRejectInvalidFiltersBeforeCallingStore()
    {
        var store = new FakeVehicleAccessStore();
        var service = CreateService(store);

        var result = await service.SearchHistoryAsync(new(
            Plate: "---",
            DriverName: "x",
            CategoryName: "Desconhecida",
            Status: "999",
            From: FixedNow,
            To: FixedNow.AddDays(-1),
            Page: 0,
            PageSize: 101), TestContext.Current.CancellationToken);

        Assert.Equal(SearchVehicleAccessesStatus.Invalid, result.Status);
        Assert.Null(store.LastSearchCriteria);
        Assert.Contains("plate", result.Errors.Keys);
        Assert.Contains("driverName", result.Errors.Keys);
        Assert.Contains("categoryName", result.Errors.Keys);
        Assert.Contains("status", result.Errors.Keys);
        Assert.Contains("period", result.Errors.Keys);
        Assert.Contains("page", result.Errors.Keys);
        Assert.Contains("pageSize", result.Errors.Keys);
    }

    [Fact]
    public async Task SearchHistoryAsync_ShouldRejectPeriodLongerThanOneYear()
    {
        var store = new FakeVehicleAccessStore();
        var service = CreateService(store);

        var result = await service.SearchHistoryAsync(new(
            From: FixedNow.AddDays(-367),
            To: FixedNow), TestContext.Current.CancellationToken);

        Assert.Equal(SearchVehicleAccessesStatus.Invalid, result.Status);
        Assert.Contains("period", result.Errors.Keys);
        Assert.Null(store.LastSearchCriteria);
    }

    [Fact]
    public async Task SearchHistoryAsync_ShouldPreserveEmptyOptionalFiltersAndExplicitPeriod()
    {
        var store = new FakeVehicleAccessStore();
        var service = CreateService(store);
        var from = FixedNow.AddDays(-5);
        var to = FixedNow.AddDays(-1);

        var result = await service.SearchHistoryAsync(
            new(From: from, To: to, Plate: " ", DriverName: " "),
            TestContext.Current.CancellationToken);

        Assert.Equal(SearchVehicleAccessesStatus.Success, result.Status);
        Assert.Null(store.LastSearchCriteria!.Plate);
        Assert.Null(store.LastSearchCriteria.DriverName);
        Assert.Null(store.LastSearchCriteria.CategoryName);
        Assert.Null(store.LastSearchCriteria.Status);
        Assert.Equal(from.UtcDateTime, store.LastSearchCriteria.FromUtc);
        Assert.Equal(to.UtcDateTime, store.LastSearchCriteria.ToUtc);
    }

    [Fact]
    public async Task CorrectAsync_ShouldValidateBeforeCallingStore()
    {
        var store = new FakeVehicleAccessStore();
        var service = CreateService(store);

        var result = await service.CorrectAsync(accessRecordId: 1, new CorrectVehicleAccessCommand(
                "",
                "Desconhecida",
                new string('x', 1001),
                "curta"), actorUserId: 7, cancellationToken: TestContext.Current.CancellationToken);

        Assert.Equal(CorrectVehicleAccessStatus.Invalid, result.Status);
        Assert.Equal(0, store.CorrectionCalls);
        Assert.Contains("objective", result.Errors.Keys);
        Assert.Contains("categoryName", result.Errors.Keys);
        Assert.Contains("observation", result.Errors.Keys);
        Assert.Contains("justification", result.Errors.Keys);
    }

    [Fact]
    public async Task CorrectAsync_ShouldNormalizeDataAndUseServerContext()
    {
        var store = new FakeVehicleAccessStore();
        var service = CreateService(store);

        var result = await service.CorrectAsync(accessRecordId: 5, new CorrectVehicleAccessCommand(
                "  Entrega autorizada  ",
                " entrega ",
                "  Conferido  ",
                "  Correção conferida pelo vigilante.  "), actorUserId: 7, cancellationToken: TestContext.Current.CancellationToken);

        Assert.Equal(CorrectVehicleAccessStatus.Success, result.Status);
        Assert.Equal(1, store.CorrectionCalls);
        Assert.Equal(5, store.LastCorrectedAccessRecordId);
        Assert.Equal("Entrega autorizada", store.LastCorrection!.Objective);
        Assert.Equal(AccessCategoryNames.Delivery, store.LastCorrection.CategoryName);
        Assert.Equal("Conferido", store.LastCorrection.Observation);
        Assert.Equal("Correção conferida pelo vigilante.",
            store.LastCorrection.Justification);
        Assert.Equal(7, store.LastCorrectionActorUserId);
        Assert.Equal(FixedNow.UtcDateTime, store.LastCorrectedAtUtc);
    }

    [Theory]
    [InlineData(VehicleAccessCorrectionStoreStatus.NotFound, CorrectVehicleAccessStatus.NotFound)]
    [InlineData(VehicleAccessCorrectionStoreStatus.Conflict, CorrectVehicleAccessStatus.Conflict)]
    public async Task CorrectAsync_ShouldMapNonSuccessStoreStatus(
        VehicleAccessCorrectionStoreStatus storeStatus,
        CorrectVehicleAccessStatus expectedStatus)
    {
        var store = new FakeVehicleAccessStore { NextCorrectionStatus = storeStatus };
        var service = CreateService(store);

        var result = await service.CorrectAsync(
            5,
            new("Objetivo atualizado", AccessCategoryNames.Visitor, null,
                "Justificativa operacional válida."),
            7,
            TestContext.Current.CancellationToken);

        Assert.Equal(expectedStatus, result.Status);
        Assert.Equal(1, store.CorrectionCalls);
        Assert.Equal(
            storeStatus == VehicleAccessCorrectionStoreStatus.Conflict,
            result.Errors.ContainsKey("accessRecord"));
    }

    [Fact]
    public async Task CloseExceptionallyAsync_ShouldValidateBeforeCallingStore()
    {
        var store = new FakeVehicleAccessStore();
        var service = CreateService(store);

        var result = await service.CloseExceptionallyAsync(5, new ExceptionallyCloseVehicleAccessCommand(
                "MotivoInexistente",
                "curta",
                FixedNow.AddMinutes(1)), actorUserId: 7, cancellationToken: TestContext.Current.CancellationToken);

        Assert.Equal(CloseVehicleAccessStatus.Invalid, result.Status);
        Assert.Equal(0, store.ExceptionalClosureCalls);
        Assert.Contains("reason", result.Errors!.Keys);
        Assert.Contains("observation", result.Errors.Keys);
        Assert.Contains("observedExitAtUtc", result.Errors.Keys);
    }

    [Fact]
    public async Task CloseExceptionallyAsync_ShouldNormalizeAndUseServerTime()
    {
        var store = new FakeVehicleAccessStore();
        var service = CreateService(store);
        var observedAt = FixedNow.AddMinutes(-15);

        await service.CloseExceptionallyAsync(5, new ExceptionallyCloseVehicleAccessCommand(
                " registrodesaidaomitido ",
                "  Saída confirmada pelo responsável operacional.  ",
                observedAt), actorUserId: 7, cancellationToken: TestContext.Current.CancellationToken);

        Assert.Equal(1, store.ExceptionalClosureCalls);
        Assert.Equal(5, store.LastExceptionallyClosedAccessRecordId);
        Assert.Equal(
            MotivoEncerramentoExcepcional.RegistroDeSaidaOmitido,
            store.LastExceptionalClosure!.Reason);
        Assert.Equal(
            "Saída confirmada pelo responsável operacional.",
            store.LastExceptionalClosure.Observation);
        Assert.Equal(observedAt.UtcDateTime, store.LastExceptionalClosure.ObservedExitAtUtc);
        Assert.Equal(FixedNow.UtcDateTime, store.LastRegularizedAtUtc);
    }

    private sealed class FixedTimeProvider(DateTimeOffset now) : TimeProvider
    {
        public override DateTimeOffset GetUtcNow() => now;
    }

    private sealed class FakeVehicleAccessStore : IVehicleAccessStore
    {
        public int RegisterCalls { get; private set; }
        public VehicleAccessStoreRegistrationStatus NextRegistrationStatus { get; init; } =
            VehicleAccessStoreRegistrationStatus.Success;
        public VehicleEntryData? LastEntry { get; private set; }
        public int LastActorUserId { get; private set; }
        public DateTime LastEntryAtUtc { get; private set; }
        public VehicleAccessSearchCriteria? LastSearchCriteria { get; private set; }
        public int CorrectionCalls { get; private set; }
        public VehicleAccessCorrectionStoreStatus NextCorrectionStatus { get; init; } =
            VehicleAccessCorrectionStoreStatus.Success;
        public int LastCorrectedAccessRecordId { get; private set; }
        public VehicleAccessCorrectionData? LastCorrection { get; private set; }
        public int LastCorrectionActorUserId { get; private set; }
        public DateTime LastCorrectedAtUtc { get; private set; }
        public int ExceptionalClosureCalls { get; private set; }
        public int LastExceptionallyClosedAccessRecordId { get; private set; }
        public ExceptionalVehicleAccessClosureData? LastExceptionalClosure { get; private set; }
        public DateTime LastRegularizedAtUtc { get; private set; }
        public int? LastExitDeadlineMinutes { get; private set; }
        public (int Id, int Minutes, DateTime Expected, int Actor, DateTime At)? LastExtension { get; private set; }

        public Task<ExtendExitDeadlineResult> TryExtendExitDeadlineAsync(
            int accessRecordId,
            int minutes,
            DateTime expectedExitDeadlineAtUtc,
            int actorUserId,
            DateTime extendedAtUtc,
            CancellationToken cancellationToken)
        {
            LastExtension = (accessRecordId, minutes, expectedExitDeadlineAtUtc, actorUserId, extendedAtUtc);
            return Task.FromResult(new ExtendExitDeadlineResult(ExtendExitDeadlineStatus.Success));
        }

        public Task<VehicleAccessStoreRegistration> TryRegisterEntryAsync(
            VehicleEntryData entry,
            int actorUserId,
            DateTime entryAtUtc,
            int? exitDeadlineMinutes,
            CancellationToken cancellationToken)
        {
            RegisterCalls++;
            LastExitDeadlineMinutes = exitDeadlineMinutes;
            LastEntry = entry;
            LastActorUserId = actorUserId;
            LastEntryAtUtc = entryAtUtc;

            return Task.FromResult(new VehicleAccessStoreRegistration(
                NextRegistrationStatus,
                NextRegistrationStatus == VehicleAccessStoreRegistrationStatus.Success
                    ? new VehicleAccessRecord(
                    1,
                    2,
                    entry.Plate,
                    3,
                    entry.DriverName,
                    entry.CategoryName,
                    entry.Objective,
                    entryAtUtc,
                    null,
                    "Aberto",
                    actorUserId,
                    null,
                    entry.Observation)
                    : null));
        }

        public Task<IReadOnlyList<VehicleAccessRecord>> ListOpenAsync(
            CancellationToken cancellationToken) =>
            Task.FromResult<IReadOnlyList<VehicleAccessRecord>>([]);

        public Task<PagedVehicleAccessResult> SearchAsync(
            VehicleAccessSearchCriteria criteria,
            CancellationToken cancellationToken)
        {
            LastSearchCriteria = criteria;
            return Task.FromResult(new PagedVehicleAccessResult([], criteria.Page,
                criteria.PageSize, 0, 0));
        }

        public Task<VehicleAccessCorrectionStoreResult> TryCorrectAsync(
            int accessRecordId,
            VehicleAccessCorrectionData correction,
            int actorUserId,
            DateTime correctedAtUtc,
            CancellationToken cancellationToken)
        {
            CorrectionCalls++;
            LastCorrectedAccessRecordId = accessRecordId;
            LastCorrection = correction;
            LastCorrectionActorUserId = actorUserId;
            LastCorrectedAtUtc = correctedAtUtc;

            return Task.FromResult(new VehicleAccessCorrectionStoreResult(
                NextCorrectionStatus,
                NextCorrectionStatus == VehicleAccessCorrectionStoreStatus.Success
                    ? new VehicleAccessRecord(
                    accessRecordId,
                    2,
                    "ABC1D23",
                    3,
                    "Condutor",
                    correction.CategoryName,
                    correction.Objective,
                    correctedAtUtc.AddHours(-1),
                    null,
                    "Aberto",
                    4,
                    actorUserId,
                    correction.Observation)
                    : null));
        }

        public Task<CloseVehicleAccessResult> TryCloseAsync(
            int accessRecordId,
            int actorUserId,
            DateTime exitAtUtc,
            CancellationToken cancellationToken) =>
            Task.FromResult(new CloseVehicleAccessResult(
                CloseVehicleAccessStatus.NotFound,
                null));

        public Task<CloseVehicleAccessResult> TryCloseExceptionallyAsync(
            int accessRecordId,
            ExceptionalVehicleAccessClosureData closure,
            int actorUserId,
            DateTime regularizedAtUtc,
            CancellationToken cancellationToken)
        {
            ExceptionalClosureCalls++;
            LastExceptionallyClosedAccessRecordId = accessRecordId;
            LastExceptionalClosure = closure;
            LastRegularizedAtUtc = regularizedAtUtc;
            return Task.FromResult(new CloseVehicleAccessResult(
                CloseVehicleAccessStatus.Success,
                null));
        }
    }
}
