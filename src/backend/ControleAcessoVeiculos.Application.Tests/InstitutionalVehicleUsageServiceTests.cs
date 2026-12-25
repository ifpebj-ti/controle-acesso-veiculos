using ControleAcessoVeiculos.Application.InstitutionalVehicleUsages;

namespace ControleAcessoVeiculos.Application.Tests;

public sealed class InstitutionalVehicleUsageServiceTests
{
    private static readonly DateTimeOffset FixedNow =
        new(2026, 8, 29, 9, 15, 0, TimeSpan.Zero);

    [Fact]
    public async Task RegisterDepartureAsync_ShouldValidateBeforeCallingStore()
    {
        var store = new FakeStore();
        var service = new InstitutionalVehicleUsageService(
            store,
            new FixedTimeProvider(FixedNow));

        var result = await service.RegisterDepartureAsync(new RegisterInstitutionalVehicleDepartureCommand(0, 0, -1, ""), actorUserId: 7, cancellationToken: TestContext.Current.CancellationToken);

        Assert.Equal(RegisterInstitutionalVehicleDepartureStatus.Invalid, result.Status);
        Assert.Contains("vehicleId", result.Errors.Keys);
        Assert.Contains("driverId", result.Errors.Keys);
        Assert.Contains("departureMileage", result.Errors.Keys);
        Assert.Contains("itinerary", result.Errors.Keys);
        Assert.Equal(0, store.DepartureCalls);
    }

    [Fact]
    public async Task RegisterDepartureAsync_ShouldNormalizeItineraryAndUseServerTime()
    {
        var store = new FakeStore();
        var service = new InstitutionalVehicleUsageService(
            store,
            new FixedTimeProvider(FixedNow));

        var result = await service.RegisterDepartureAsync(new RegisterInstitutionalVehicleDepartureCommand(
                VehicleId: 10,
                DriverId: 11,
                DepartureMileage: 12500,
                Itinerary: "  Campus - Unidade rural  "), actorUserId: 7, cancellationToken: TestContext.Current.CancellationToken);

        Assert.Equal(RegisterInstitutionalVehicleDepartureStatus.Success, result.Status);
        Assert.Equal("Campus - Unidade rural", store.LastItinerary);
        Assert.Equal(FixedNow.UtcDateTime, store.LastOccurredAtUtc);
        Assert.Equal(7, store.LastActorUserId);
    }

    [Theory]
    [InlineData(
        InstitutionalVehicleDepartureStoreStatus.VehicleConflict,
        "vehicle",
        "O veículo já possui um uso institucional aberto.")]
    [InlineData(
        InstitutionalVehicleDepartureStoreStatus.VehicleHasOpenAccess,
        "vehicle",
        "O veículo tem um acesso aberto no campus. Registre a saída em Acessos em aberto antes da viagem.")]
    [InlineData(
        InstitutionalVehicleDepartureStoreStatus.DriverConflict,
        "driverId",
        "O motorista já está em uma viagem aberta. Registre o retorno antes de uma nova saída.")]
    public async Task RegisterDepartureAsync_ShouldIdentifyConflictSource(
        InstitutionalVehicleDepartureStoreStatus storeStatus,
        string expectedKey,
        string expectedMessage)
    {
        var service = new InstitutionalVehicleUsageService(
            new FakeStore { DepartureStatus = storeStatus },
            new FixedTimeProvider(FixedNow));

        var result = await service.RegisterDepartureAsync(new RegisterInstitutionalVehicleDepartureCommand(10, 11, 12500, "Campus"), actorUserId: 7, cancellationToken: TestContext.Current.CancellationToken);

        Assert.Equal(RegisterInstitutionalVehicleDepartureStatus.Conflict, result.Status);
        Assert.Null(result.Usage);
        var error = Assert.Single(result.Errors);
        Assert.Equal(expectedKey, error.Key);
        Assert.Equal(expectedMessage, Assert.Single(error.Value));
    }

    [Fact]
    public async Task RegisterReturnAsync_ShouldValidateBeforeCallingStore()
    {
        var store = new FakeStore();
        var service = new InstitutionalVehicleUsageService(
            store,
            new FixedTimeProvider(FixedNow));

        var result = await service.RegisterReturnAsync(usageId: 0, new RegisterInstitutionalVehicleReturnCommand(ReturnMileage: -1), actorUserId: 7, cancellationToken: TestContext.Current.CancellationToken);

        Assert.Equal(RegisterInstitutionalVehicleReturnStatus.Invalid, result.Status);
        Assert.Contains("usageId", result.Errors.Keys);
        Assert.Contains("returnMileage", result.Errors.Keys);
        Assert.Equal(0, store.ReturnCalls);
    }

    [Theory]
    [InlineData(InstitutionalVehicleReturnStoreStatus.Success, RegisterInstitutionalVehicleReturnStatus.Success, false)]
    [InlineData(InstitutionalVehicleReturnStoreStatus.InvalidMileage, RegisterInstitutionalVehicleReturnStatus.Invalid, true)]
    [InlineData(InstitutionalVehicleReturnStoreStatus.NotFound, RegisterInstitutionalVehicleReturnStatus.NotFound, false)]
    [InlineData(InstitutionalVehicleReturnStoreStatus.Conflict, RegisterInstitutionalVehicleReturnStatus.Conflict, false)]
    public async Task RegisterReturnAsync_ShouldReportTheStoreOutcome(
        InstitutionalVehicleReturnStoreStatus stored, RegisterInstitutionalVehicleReturnStatus expected, bool mileageError)
    {
        var store = new FakeStore { ReturnStatus = stored };
        var service = new InstitutionalVehicleUsageService(store, new FixedTimeProvider(FixedNow));

        var result = await service.RegisterReturnAsync(42, new(12580), 7, TestContext.Current.CancellationToken);

        Assert.Equal(expected, result.Status);
        Assert.Equal(mileageError, result.Errors.ContainsKey("returnMileage"));
        Assert.Equal((12580, false), store.LastReturn);
        await service.RegisterReturnAsync(42, new(12580, true), 7, TestContext.Current.CancellationToken);
        Assert.Equal((12580, true), store.LastReturn);
    }

    [Theory]
    [InlineData(100, 99, true)]
    [InlineData(100, 100, false)]
    [InlineData(100, null, false)]
    public void UsageRecord_ShouldBeUnderReviewOnlyWhenTheReturnIsBelowTheDeparture(
        int departure, int? returned, bool expected)
    {
        var record = new InstitutionalVehicleUsageRecord(1, 2, "ABC1D23", null, 3, "Motorista de Teste",
            FixedNow.UtcDateTime, departure, "Rota fictícia", null, returned, "Concluido", 7, null);

        Assert.Equal(expected, record.MileageUnderReview);
    }

    [Theory]
    [InlineData(null)]
    [InlineData(true)]
    [InlineData(false)]
    public async Task SearchHistoryAsync_ShouldForwardTheReviewFilter(bool? underReview)
    {
        var store = new FakeStore();
        var service = new InstitutionalVehicleUsageService(store, new FixedTimeProvider(FixedNow));

        await service.SearchHistoryAsync(new(MileageUnderReview: underReview), TestContext.Current.CancellationToken);

        Assert.Equal(underReview, store.LastSearchCriteria!.MileageUnderReview);
    }

    [Fact]
    public async Task SearchHistoryAsync_ShouldUseDefaultPeriodAndNormalizeFilters()
    {
        var store = new FakeStore();
        var service = new InstitutionalVehicleUsageService(
            store,
            new FixedTimeProvider(FixedNow));

        var result = await service.SearchHistoryAsync(new(
            Plate: " ifp-1e23 ",
            VehicleIdentification: " frota-001 "), TestContext.Current.CancellationToken);

        Assert.Equal(SearchInstitutionalVehicleUsagesStatus.Success, result.Status);
        Assert.NotNull(store.LastSearchCriteria);
        Assert.Equal("IFP1E23", store.LastSearchCriteria.Plate);
        Assert.Equal("FROTA-001", store.LastSearchCriteria.VehicleIdentification);
        Assert.Equal(FixedNow.AddDays(-30).UtcDateTime, store.LastSearchCriteria.FromUtc);
        Assert.Equal(FixedNow.UtcDateTime, store.LastSearchCriteria.ToUtc);
        Assert.Equal(1, store.LastSearchCriteria.Page);
        Assert.Equal(25, store.LastSearchCriteria.PageSize);
    }

    [Fact]
    public async Task SearchHistoryAsync_ShouldRejectInvalidPeriodPaginationAndFilters()
    {
        var store = new FakeStore();
        var service = new InstitutionalVehicleUsageService(
            store,
            new FixedTimeProvider(FixedNow));

        var result = await service.SearchHistoryAsync(new(
            VehicleId: 0,
            DriverId: -1,
            Plate: "---",
            VehicleIdentification: new string('x', 101),
            From: FixedNow,
            To: FixedNow.AddDays(-1),
            Page: 0,
            PageSize: 101), TestContext.Current.CancellationToken);

        Assert.Equal(SearchInstitutionalVehicleUsagesStatus.Invalid, result.Status);
        Assert.Contains("vehicleId", result.Errors.Keys);
        Assert.Contains("driverId", result.Errors.Keys);
        Assert.Contains("plate", result.Errors.Keys);
        Assert.Contains("vehicleIdentification", result.Errors.Keys);
        Assert.Contains("period", result.Errors.Keys);
        Assert.Contains("page", result.Errors.Keys);
        Assert.Contains("pageSize", result.Errors.Keys);
        Assert.Null(store.LastSearchCriteria);
    }

    [Fact]
    public async Task SearchHistoryAsync_ShouldRejectPeriodLongerThanOneYear()
    {
        var store = new FakeStore();
        var service = new InstitutionalVehicleUsageService(
            store,
            new FixedTimeProvider(FixedNow));

        var result = await service.SearchHistoryAsync(new(
            From: FixedNow.AddDays(-367),
            To: FixedNow), TestContext.Current.CancellationToken);

        Assert.Equal(SearchInstitutionalVehicleUsagesStatus.Invalid, result.Status);
        Assert.Contains("period", result.Errors.Keys);
        Assert.Null(store.LastSearchCriteria);
    }

    private sealed class FixedTimeProvider(DateTimeOffset now) : TimeProvider
    {
        public override DateTimeOffset GetUtcNow() => now;
    }

    private sealed class FakeStore : IInstitutionalVehicleUsageStore
    {
        public InstitutionalVehicleDepartureStoreStatus DepartureStatus { get; init; }
        public int DepartureCalls { get; private set; }
        public InstitutionalVehicleReturnStoreStatus ReturnStatus { get; init; }
        public (int Mileage, bool DepartureDisputed) LastReturn { get; private set; }
        public int ReturnCalls { get; private set; }
        public string? LastItinerary { get; private set; }
        public int LastActorUserId { get; private set; }
        public DateTime LastOccurredAtUtc { get; private set; }
        public InstitutionalVehicleUsageSearchCriteria? LastSearchCriteria { get; private set; }

        public Task<InstitutionalVehicleDepartureStoreResult> TryRegisterDepartureAsync(
            int vehicleId,
            int driverId,
            int departureMileage,
            string itinerary,
            int actorUserId,
            DateTime departureAtUtc,
            CancellationToken cancellationToken)
        {
            DepartureCalls++;
            LastItinerary = itinerary;
            LastActorUserId = actorUserId;
            LastOccurredAtUtc = departureAtUtc;

            if (DepartureStatus != InstitutionalVehicleDepartureStoreStatus.Success)
            {
                return Task.FromResult(new InstitutionalVehicleDepartureStoreResult(
                    DepartureStatus,
                    null));
            }

            return Task.FromResult(new InstitutionalVehicleDepartureStoreResult(
                InstitutionalVehicleDepartureStoreStatus.Success,
                CreateRecord(
                    vehicleId,
                    driverId,
                    departureMileage,
                    itinerary,
                    actorUserId,
                    departureAtUtc)));
        }

        public Task<IReadOnlyList<InstitutionalVehicleUsageRecord>> ListOpenAsync(
            CancellationToken cancellationToken) =>
            Task.FromResult<IReadOnlyList<InstitutionalVehicleUsageRecord>>([]);

        public Task<PagedInstitutionalVehicleUsageResult> SearchAsync(
            InstitutionalVehicleUsageSearchCriteria criteria,
            CancellationToken cancellationToken)
        {
            LastSearchCriteria = criteria;
            return Task.FromResult(new PagedInstitutionalVehicleUsageResult(
                [],
                criteria.Page,
                criteria.PageSize,
                0,
                0));
        }

        public Task<InstitutionalVehicleReturnStoreResult> TryRegisterReturnAsync(
            int usageId,
            int returnMileage,
            bool departureMileageDisputed,
            int actorUserId,
            DateTime returnAtUtc,
            CancellationToken cancellationToken)
        {
            ReturnCalls++;
            LastReturn = (returnMileage, departureMileageDisputed);
            return Task.FromResult(new InstitutionalVehicleReturnStoreResult(ReturnStatus, null));
        }

        private static InstitutionalVehicleUsageRecord CreateRecord(
            int vehicleId,
            int driverId,
            int departureMileage,
            string itinerary,
            int actorUserId,
            DateTime departureAtUtc) =>
            new(
                1,
                vehicleId,
                "ABC1D23",
                null,
                driverId,
                "Motorista de Teste",
                departureAtUtc,
                departureMileage,
                itinerary,
                null,
                null,
                "EmUso",
                actorUserId,
                null);
    }
}
