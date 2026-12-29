using ControleAcessoVeiculos.Application.EventAuthorizations;

namespace ControleAcessoVeiculos.Application.Tests;

public sealed class EventAuthorizationServiceTests
{
    private static readonly DateTimeOffset FixedNow =
        new(2026, 8, 30, 12, 0, 0, TimeSpan.Zero);

    [Theory]
    [InlineData("\0")]
    [InlineData("Evento\0Teste")]
    [InlineData(" Evento\0 ")]
    public async Task SearchRejectsNullCharacterBeforeCallingStore(string name)
    {
        var store = new FakeStore();
        var result = await CreateService(store).SearchAsync(
            new SearchEventAuthorizationsCommand(Name: name),
            TestContext.Current.CancellationToken);

        Assert.Equal(EventAuthorizationOperationStatus.Invalid, result.Status);
        Assert.Contains("name", result.Errors.Keys);
        Assert.Null(store.LastCriteria);
    }

    [Fact]
    public async Task SearchPreservesUnicodeAndPunctuation()
    {
        var store = new FakeStore();
        var result = await CreateService(store).SearchAsync(
            new SearchEventAuthorizationsCommand(Name: "  São João D'Ávila  "),
            TestContext.Current.CancellationToken);

        Assert.Equal(EventAuthorizationOperationStatus.Success, result.Status);
        Assert.Equal("São João D'Ávila", store.LastCriteria?.Name);
    }

    [Fact]
    public async Task CreateAsync_ShouldValidateBeforeCallingStore()
    {
        var store = new FakeStore();
        var service = CreateService(store);

        var result = await service.CreateAsync(new CreateEventAuthorizationCommand(
                null,
                null,
            null,
                FixedNow.AddDays(2),
                FixedNow.AddDays(1),
                null,
                false,
            null,
                []), actorUserId: 7, cancellationToken: TestContext.Current.CancellationToken);

        Assert.Equal(EventAuthorizationOperationStatus.Invalid, result.Status);
        Assert.Contains("name", result.Errors.Keys);
        Assert.Contains("responsibleContact", result.Errors.Keys);
        Assert.Contains("parkingLocation", result.Errors.Keys);
        Assert.Contains("period", result.Errors.Keys);
        Assert.Contains("vehicleRules", result.Errors.Keys);
        Assert.Equal(0, store.CreateCalls);
    }

    [Fact]
    public async Task CreateAsync_ShouldNormalizeRulesAndUseServerTime()
    {
        var store = new FakeStore();
        var service = CreateService(store);

        var result = await service.CreateAsync(ValidCommand([
                new(" automóvel ", 1, " abc-1d23 "),
                new(" ônibus ", 3)
            ]), actorUserId: 7, cancellationToken: TestContext.Current.CancellationToken);

        Assert.Equal(EventAuthorizationOperationStatus.Success, result.Status);
        Assert.Equal(1, store.CreateCalls);
        Assert.Equal(FixedNow.UtcDateTime, store.LastOccurredAtUtc);
        Assert.Equal("AUTOMÓVEL", store.LastData!.VehicleRules[0].VehicleType);
        Assert.Equal("extensao@example.test", store.LastData.ResponsibleEmail);
        Assert.Equal("Interno", store.LastData.ParkingLocation.ToString());
        Assert.Equal("ABC1D23", store.LastData.VehicleRules[0].Plate);
        Assert.Equal("ÔNIBUS", store.LastData.VehicleRules[1].VehicleType);
    }

    [Fact]
    public async Task CreateAsync_ShouldPassTheRequestKeyAndRefuseAnEmptyOne()
    {
        var store = new FakeStore { NextStoreStatus = EventAuthorizationStoreStatus.AlreadyCreated };
        var service = CreateService(store);
        var command = ValidCommand([new("Van", 1)]);

        var empty = await service.CreateAsync(command with { RequestKey = Guid.Empty }, actorUserId: 7,
            cancellationToken: TestContext.Current.CancellationToken);

        Assert.Equal(EventAuthorizationOperationStatus.Invalid, empty.Status);
        Assert.Equal("requestKey", Assert.Single(empty.Errors).Key);
        Assert.Equal(0, store.CreateCalls);

        var key = Guid.NewGuid();
        var repeated = await service.CreateAsync(command with { RequestKey = key }, actorUserId: 7,
            cancellationToken: TestContext.Current.CancellationToken);

        Assert.Equal(EventAuthorizationOperationStatus.AlreadyCreated, repeated.Status);
        Assert.NotNull(repeated.Event);
        Assert.Equal(key, store.LastData!.RequestKey);
    }

    [Fact]
    public async Task CreateAsync_ShouldRejectDuplicateAndNonUnitPlateRules()
    {
        var store = new FakeStore();
        var service = CreateService(store);

        var result = await service.CreateAsync(ValidCommand([
                new("Automóvel", 2, "ABC-1234"),
                new("Van", 1, "ABC1234"),
                new("Ônibus", 2),
                new(" ônibus ", 3)
            ]), actorUserId: 7, cancellationToken: TestContext.Current.CancellationToken);

        Assert.Equal(EventAuthorizationOperationStatus.Invalid, result.Status);
        Assert.Contains("vehicleRules[0]", result.Errors.Keys);
        Assert.Contains("vehicleRules[1]", result.Errors.Keys);
        Assert.Contains("vehicleRules[3]", result.Errors.Keys);
        Assert.Equal(0, store.CreateCalls);
    }

    [Theory]
    [InlineData("contato inválido", "Interno")]
    [InlineData("+55 81 9999-0000", "Garagem")]
    public async Task CreateAsync_ShouldRejectInvalidContactOrParking(
        string responsibleContact,
        string parkingLocation)
    {
        var store = new FakeStore();
        var service = CreateService(store);
        var command = ValidCommand([new("Automóvel", 1)]) with
        {
            ResponsibleContact = responsibleContact,
            ParkingLocation = parkingLocation
        };

        var result = await service.CreateAsync(
            command,
            actorUserId: 7,
            cancellationToken: TestContext.Current.CancellationToken);

        Assert.Equal(EventAuthorizationOperationStatus.Invalid, result.Status);
        Assert.Equal(0, store.CreateCalls);
    }

    [Fact]
    public async Task CreateAsync_ShouldPreferSeparateContactAndNormalizePhone()
    {
        var store = new FakeStore();

        var result = await CreateService(store).CreateAsync(
            ValidCommand([new("Automóvel", 1)]) with
            {
                ResponsibleEmail = " organizacao@example.test ",
                ResponsiblePhone = " (81) 99999-0000 "
            },
            7,
            TestContext.Current.CancellationToken);

        Assert.Equal(EventAuthorizationOperationStatus.Success, result.Status);
        Assert.Null(store.LastData!.LegacyContact);
        Assert.Equal("organizacao@example.test", store.LastData.ResponsibleEmail);
        Assert.Equal("+5581999990000", store.LastData.ResponsiblePhone);
    }

    [Theory]
    [InlineData("invalido", null, "responsibleEmail")]
    [InlineData(null, "3726-1234", "responsiblePhone")]
    [InlineData("organizacao@example.test", "123", "responsiblePhone")]
    [InlineData(" ", "", "responsibleContact")]
    public async Task CreateAsync_ShouldRejectInvalidSeparateContact(
        string? email,
        string? phone,
        string expectedKey)
    {
        var store = new FakeStore();

        var result = await CreateService(store).CreateAsync(
            ValidCommand([new("Automóvel", 1)]) with
            {
                ResponsibleContact = null,
                ResponsibleEmail = email,
                ResponsiblePhone = phone
            },
            7,
            TestContext.Current.CancellationToken);

        Assert.Equal(EventAuthorizationOperationStatus.Invalid, result.Status);
        Assert.Equal(expectedKey, Assert.Single(result.Errors).Key);
        Assert.Equal(0, store.CreateCalls);
    }

    [Fact]
    public async Task CreateAsync_ShouldRejectNumericOnlyPlateRule()
    {
        var store = new FakeStore();
        var service = CreateService(store);

        var result = await service.CreateAsync(
            ValidCommand([new("Automóvel", 1, "777777")]),
            7,
            TestContext.Current.CancellationToken);

        Assert.Equal(EventAuthorizationOperationStatus.Invalid, result.Status);
        Assert.Contains("vehicleRules[0]", result.Errors.Keys);
        Assert.Equal(0, store.CreateCalls);
    }

    [Fact]
    public async Task SearchAsync_ShouldUseBoundedDefaultPeriod()
    {
        var store = new FakeStore();
        var service = CreateService(store);

        var result = await service.SearchAsync(new SearchEventAuthorizationsCommand(), TestContext.Current.CancellationToken);

        Assert.Equal(EventAuthorizationOperationStatus.Success, result.Status);
        Assert.Equal(FixedNow.UtcDateTime, store.LastCriteria!.FromUtc);
        Assert.Equal(FixedNow.AddDays(30).UtcDateTime, store.LastCriteria.ToUtc);
        Assert.True(store.LastCriteria.Active);
    }

    [Theory]
    [InlineData(-1, 25)]
    [InlineData(10001, 25)]
    [InlineData(1, 0)]
    [InlineData(1, 101)]
    public async Task SearchAsync_ShouldRejectInvalidPagination(int page, int pageSize)
    {
        var store = new FakeStore();
        var service = CreateService(store);

        var result = await service.SearchAsync(
            new SearchEventAuthorizationsCommand(Page: page, PageSize: pageSize),
            TestContext.Current.CancellationToken);

        Assert.Equal(EventAuthorizationOperationStatus.Invalid, result.Status);
        Assert.Null(store.LastCriteria);
    }

    [Fact]
    public async Task SearchAsync_ShouldRejectInvalidPeriodAndLongName()
    {
        var store = new FakeStore();
        var service = CreateService(store);

        var result = await service.SearchAsync(
            new SearchEventAuthorizationsCommand(
                FromUtc: FixedNow.AddDays(367),
                ToUtc: FixedNow,
                Name: new string('N', 201)),
            TestContext.Current.CancellationToken);

        Assert.Equal(EventAuthorizationOperationStatus.Invalid, result.Status);
        Assert.Contains("period", result.Errors.Keys);
        Assert.Contains("name", result.Errors.Keys);
        Assert.Null(store.LastCriteria);
    }

    [Fact]
    public async Task SearchAsync_ShouldNormalizeExplicitCriteria()
    {
        var store = new FakeStore();
        var service = CreateService(store);
        var from = FixedNow.AddDays(-1);
        var to = FixedNow.AddDays(1);

        var result = await service.SearchAsync(
            new SearchEventAuthorizationsCommand(
                FromUtc: from,
                ToUtc: to,
                Name: "  Jardim Digital  ",
                Active: false,
                Page: 2,
                PageSize: 10),
            TestContext.Current.CancellationToken);

        Assert.Equal(EventAuthorizationOperationStatus.Success, result.Status);
        Assert.Equal("Jardim Digital", store.LastCriteria!.Name);
        Assert.False(store.LastCriteria.Active);
        Assert.Equal(2, store.LastCriteria.Page);
        Assert.Equal(10, store.LastCriteria.PageSize);
    }

    [Fact]
    public async Task CreateAsync_ShouldRejectOversizedFieldsAndInvalidRuleBounds()
    {
        var store = new FakeStore();
        var service = CreateService(store);
        var command = ValidCommand([
            new(new string('V', 51), 1),
            new("Automóvel", 0),
            new("Van", 1001)
        ]) with
        {
            Name = new string('N', 201),
            Responsible = new string('R', 201),
            ResponsibleContact = new string('C', 255),
            Area = new string('A', 201),
            Notes = new string('O', 1001)
        };

        var result = await service.CreateAsync(
            command,
            7,
            TestContext.Current.CancellationToken);

        Assert.Equal(EventAuthorizationOperationStatus.Invalid, result.Status);
        Assert.Contains("name", result.Errors.Keys);
        Assert.Contains("responsible", result.Errors.Keys);
        Assert.Contains("responsibleContact", result.Errors.Keys);
        Assert.Contains("area", result.Errors.Keys);
        Assert.Contains("notes", result.Errors.Keys);
        Assert.Contains("vehicleRules[0]", result.Errors.Keys);
        Assert.Contains("vehicleRules[1]", result.Errors.Keys);
        Assert.Contains("vehicleRules[2]", result.Errors.Keys);
        Assert.Equal(0, store.CreateCalls);
    }

    [Theory]
    [InlineData(EventAuthorizationStoreStatus.Success, EventAuthorizationOperationStatus.Success)]
    [InlineData(EventAuthorizationStoreStatus.NotFound, EventAuthorizationOperationStatus.NotFound)]
    [InlineData(EventAuthorizationStoreStatus.Conflict, EventAuthorizationOperationStatus.Conflict)]
    public async Task UpdateAsync_ShouldMapStoreStatus(
        EventAuthorizationStoreStatus storeStatus,
        EventAuthorizationOperationStatus expectedStatus)
    {
        var store = new FakeStore { NextStoreStatus = storeStatus };
        var service = CreateService(store);

        var result = await service.UpdateAsync(
            10,
            new UpdateEventAuthorizationCommand(
                "Evento",
                "Responsável",
                "responsavel@example.test",
                FixedNow.AddDays(1),
                FixedNow.AddDays(2),
                "Campus",
                false,
                "Externo",
                [new("Automóvel", 1)],
                null),
            7,
            TestContext.Current.CancellationToken);

        Assert.Equal(expectedStatus, result.Status);
        Assert.Equal(1, store.UpdateCalls);
    }

    [Fact]
    public async Task UpdateAsync_ShouldCompareVersionInMicroseconds()
    {
        var store = new FakeStore();
        var version = new DateTimeOffset(2026, 8, 30, 9, 0, 0, TimeSpan.FromHours(-3)).AddTicks(1234567);

        await CreateService(store).UpdateAsync(
            10,
            new UpdateEventAuthorizationCommand("Evento", "Responsável", "responsavel@example.test",
                FixedNow.AddDays(1), FixedNow.AddDays(2), "Campus", false, "Externo", [new("Automóvel", 1)],
                ExpectedVersionUtc: version),
            7,
            TestContext.Current.CancellationToken);

        Assert.Equal(FixedNow.UtcDateTime.AddTicks(1234560), store.LastData!.ExpectedVersionUtc);
    }

    [Fact]
    public async Task UpdateAsync_ShouldRejectNonPositiveId()
    {
        var store = new FakeStore();
        var service = CreateService(store);
        var command = ValidCommand([new("Automóvel", 1)]);

        var result = await service.UpdateAsync(
            0,
            new UpdateEventAuthorizationCommand(
                command.Name,
                command.Responsible,
                command.ResponsibleContact,
                command.StartsAtUtc,
                command.EndsAtUtc,
                command.Area,
                command.OvernightAllowed,
                command.ParkingLocation,
                command.VehicleRules,
                command.Notes),
            7,
            TestContext.Current.CancellationToken);

        Assert.Equal(EventAuthorizationOperationStatus.Invalid, result.Status);
        Assert.Contains("eventId", result.Errors.Keys);
        Assert.Equal(0, store.UpdateCalls);
    }

    [Fact]
    public async Task CancelAsync_ShouldValidateIdAndUseActor()
    {
        var store = new FakeStore();
        var service = CreateService(store);

        var invalid = await service.CancelAsync(0, actorUserId: 7, cancellationToken: TestContext.Current.CancellationToken);
        var success = await service.CancelAsync(10, actorUserId: 7, cancellationToken: TestContext.Current.CancellationToken);

        Assert.Equal(EventAuthorizationOperationStatus.Invalid, invalid.Status);
        Assert.Equal(EventAuthorizationOperationStatus.Success, success.Status);
        Assert.Equal(1, store.CancelCalls);
        Assert.Equal(7, store.LastActorUserId);
    }

    [Theory]
    [InlineData(EventAuthorizationStoreStatus.NotFound, EventAuthorizationOperationStatus.NotFound)]
    [InlineData(EventAuthorizationStoreStatus.Conflict, EventAuthorizationOperationStatus.Conflict)]
    public async Task CancelAsync_ShouldMapNonSuccessStatus(
        EventAuthorizationStoreStatus storeStatus,
        EventAuthorizationOperationStatus expectedStatus)
    {
        var store = new FakeStore { NextStoreStatus = storeStatus };
        var service = CreateService(store);

        var result = await service.CancelAsync(
            10,
            7,
            TestContext.Current.CancellationToken);

        Assert.Equal(expectedStatus, result.Status);
    }

    private static EventAuthorizationService CreateService(FakeStore store) =>
        new(store, new FixedTimeProvider(FixedNow));

    private static CreateEventAuthorizationCommand ValidCommand(
        IReadOnlyList<EventVehicleRuleInput> rules) =>
        new(
            " Jardim Digital ",
            " Coordenação de Extensão ",
            " extensao@example.test ",
            FixedNow.AddDays(1),
            FixedNow.AddDays(2),
            " Pátio central ",
            true,
            "Interno",
            rules,
            " Evento acadêmico ");

    private sealed class FixedTimeProvider(DateTimeOffset now) : TimeProvider
    {
        public override DateTimeOffset GetUtcNow() => now;
    }

    private sealed class FakeStore : IEventAuthorizationStore
    {
        public int CreateCalls { get; private set; }
        public int UpdateCalls { get; private set; }
        public int CancelCalls { get; private set; }
        public EventAuthorizationStoreStatus NextStoreStatus { get; init; } =
            EventAuthorizationStoreStatus.Success;
        public int LastActorUserId { get; private set; }
        public DateTime LastOccurredAtUtc { get; private set; }
        public EventAuthorizationData? LastData { get; private set; }
        public EventAuthorizationSearchCriteria? LastCriteria { get; private set; }

        public Task<EventAuthorizationStoreResult> TryCreateAsync(
            EventAuthorizationData data,
            int actorUserId,
            DateTime occurredAtUtc,
            CancellationToken cancellationToken)
        {
            CreateCalls++;
            LastData = data;
            LastActorUserId = actorUserId;
            LastOccurredAtUtc = occurredAtUtc;
            return Task.FromResult(new EventAuthorizationStoreResult(
                NextStoreStatus,
                Map(data, actorUserId, occurredAtUtc)));
        }

        public Task<PagedEventAuthorizations> SearchAsync(
            EventAuthorizationSearchCriteria criteria,
            CancellationToken cancellationToken)
        {
            LastCriteria = criteria;
            return Task.FromResult(new PagedEventAuthorizations([], 1, 25, 0, 0));
        }

        public Task<EventAuthorizationStoreResult> TryUpdateAsync(
            int eventId,
            EventAuthorizationData data,
            int actorUserId,
            DateTime occurredAtUtc,
            CancellationToken cancellationToken)
        {
            UpdateCalls++;
            LastData = data;
            LastActorUserId = actorUserId;
            LastOccurredAtUtc = occurredAtUtc;
            return Task.FromResult(new EventAuthorizationStoreResult(
                NextStoreStatus,
                Map(data, actorUserId, occurredAtUtc) with { Id = eventId }));
        }

        public Task<EventAuthorizationStoreStatus> TryCancelAsync(
            int eventId,
            int actorUserId,
            DateTime occurredAtUtc,
            CancellationToken cancellationToken)
        {
            CancelCalls++;
            LastActorUserId = actorUserId;
            LastOccurredAtUtc = occurredAtUtc;
            return Task.FromResult(NextStoreStatus);
        }

        private static EventAuthorizationRecord Map(
            EventAuthorizationData data,
            int actorUserId,
            DateTime occurredAtUtc) =>
            new(
                1,
                data.Name,
                data.Responsible,
                data.ResponsibleEmail ?? data.ResponsiblePhone,
                data.ResponsibleEmail,
                data.ResponsiblePhone,
                data.StartsAtUtc,
                data.EndsAtUtc,
                data.Area,
                data.OvernightAllowed,
                data.ParkingLocation.ToString(),
                data.Notes,
                true,
                actorUserId,
                occurredAtUtc,
                null,
                null,
                []);
    }
}
