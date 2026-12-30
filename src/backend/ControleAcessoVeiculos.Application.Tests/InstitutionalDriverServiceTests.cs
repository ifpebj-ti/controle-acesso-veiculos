using ControleAcessoVeiculos.Application.InstitutionalDrivers;

namespace ControleAcessoVeiculos.Application.Tests;

public sealed class InstitutionalDriverServiceTests
{
    private static readonly DateTimeOffset FixedNow =
        new(2026, 8, 29, 12, 30, 0, TimeSpan.Zero);

    [Fact]
    public async Task AuthorizeAsync_ShouldValidateBeforeCallingStore()
    {
        var store = new FakeStore();
        var service = new InstitutionalDriverService(
            store,
            new FixedTimeProvider(FixedNow));

        var result = await service.AuthorizeAsync(new AuthorizeInstitutionalDriverCommand("", "CPF", null), actorUserId: 7, cancellationToken: TestContext.Current.CancellationToken);

        Assert.Equal(AuthorizeInstitutionalDriverStatus.Invalid, result.Status);
        Assert.Contains("name", result.Errors.Keys);
        Assert.Contains("document", result.Errors.Keys);
        Assert.Equal(0, store.AuthorizeCalls);
    }

    [Fact]
    public async Task AuthorizeAsync_ShouldNormalizeDataAndUseServerTime()
    {
        var store = new FakeStore();
        var service = new InstitutionalDriverService(
            store,
            new FixedTimeProvider(FixedNow));

        var result = await service.AuthorizeAsync(new AuthorizeInstitutionalDriverCommand(
                " Motorista de Teste ",
                " cpf ",
                " 12345678900 "), actorUserId: 7, cancellationToken: TestContext.Current.CancellationToken);

        Assert.Equal(AuthorizeInstitutionalDriverStatus.Success, result.Status);
        Assert.NotNull(store.LastDriver);
        Assert.Equal("Motorista de Teste", store.LastDriver.Name);
        Assert.Equal("CPF", store.LastDriver.DocumentType);
        Assert.Equal("12345678900", store.LastDriver.DocumentNumber);
        Assert.Equal(7, store.LastActorUserId);
        Assert.Equal(FixedNow.UtcDateTime, store.LastOccurredAtUtc);
    }

    [Fact]
    public async Task AuthorizeAsync_ShouldPassTheRequestKeyAndRefuseAnEmptyOne()
    {
        var store = new FakeStore();
        var service = new InstitutionalDriverService(store, new FixedTimeProvider(FixedNow));

        var empty = await service.AuthorizeAsync(
            new AuthorizeInstitutionalDriverCommand("Motorista", RequestKey: Guid.Empty),
            actorUserId: 7,
            TestContext.Current.CancellationToken);

        Assert.Equal(AuthorizeInstitutionalDriverStatus.Invalid, empty.Status);
        Assert.Equal("requestKey", Assert.Single(empty.Errors).Key);
        Assert.Equal(0, store.AuthorizeCalls);

        var key = Guid.NewGuid();
        await service.AuthorizeAsync(
            new AuthorizeInstitutionalDriverCommand("Motorista", RequestKey: key),
            actorUserId: 7,
            TestContext.Current.CancellationToken);

        Assert.Equal(key, store.LastDriver!.RequestKey);
    }

    [Theory]
    [InlineData(InstitutionalDriverStoreAuthorizationStatus.NameMatchesActiveDriver, "possibleDuplicate", "ativo")]
    [InlineData(InstitutionalDriverStoreAuthorizationStatus.NameMatchesInactiveDriver, "possibleDuplicate", "desativado")]
    [InlineData(InstitutionalDriverStoreAuthorizationStatus.Conflict, "driver", "autorização")]
    public async Task AuthorizeAsync_ShouldExplainEachConflict(
        InstitutionalDriverStoreAuthorizationStatus status, string expectedKey, string expectedText)
    {
        var store = new FakeStore { Refusal = status };
        var service = new InstitutionalDriverService(store, new FixedTimeProvider(FixedNow));

        var result = await service.AuthorizeAsync(
            new AuthorizeInstitutionalDriverCommand("Motorista", ConfirmPossibleDuplicate: true),
            actorUserId: 7,
            TestContext.Current.CancellationToken);

        Assert.Equal(AuthorizeInstitutionalDriverStatus.Conflict, result.Status);
        Assert.Contains(expectedText, Assert.Single(result.Errors[expectedKey]));
        Assert.True(store.LastDriver!.ConfirmPossibleDuplicate);
    }

    [Theory]
    [InlineData(InstitutionalDriverStoreReactivationStatus.Success, ReactivateInstitutionalDriverStatus.Success, null, null)]
    [InlineData(InstitutionalDriverStoreReactivationStatus.NotFound, ReactivateInstitutionalDriverStatus.NotFound, null, null)]
    [InlineData(InstitutionalDriverStoreReactivationStatus.AlreadyActive, ReactivateInstitutionalDriverStatus.Conflict, "driver", "já está ativo")]
    [InlineData(InstitutionalDriverStoreReactivationStatus.PersonInactive, ReactivateInstitutionalDriverStatus.Conflict, "driver", "pessoa está inativa")]
    [InlineData(InstitutionalDriverStoreReactivationStatus.NameMatchesActiveDriver, ReactivateInstitutionalDriverStatus.Conflict, "possibleDuplicate", "Confirme")]
    public async Task ReactivateAsync_ShouldExplainEachOutcome(
        InstitutionalDriverStoreReactivationStatus stored,
        ReactivateInstitutionalDriverStatus expected,
        string? expectedKey,
        string? expectedText)
    {
        var store = new FakeStore { Reactivation = stored };
        var service = new InstitutionalDriverService(store, new FixedTimeProvider(FixedNow));

        var result = await service.ReactivateAsync(10, true, 7, TestContext.Current.CancellationToken);

        Assert.Equal(expected, result.Status);
        Assert.Equal((10, true), store.LastReactivation);
        Assert.Equal(7, store.LastActorUserId);
        Assert.Equal(FixedNow.UtcDateTime, store.LastOccurredAtUtc);
        if (expectedKey is null)
        {
            Assert.Empty(result.Errors);
        }
        else
        {
            Assert.Contains(expectedText!, Assert.Single(result.Errors[expectedKey]));
        }
    }

    [Fact]
    public async Task Lists_ShouldRequestTheMatchingState()
    {
        var store = new FakeStore();
        var service = new InstitutionalDriverService(store, new FixedTimeProvider(FixedNow));

        await service.ListActiveAsync(TestContext.Current.CancellationToken);
        await service.ListInactiveAsync(TestContext.Current.CancellationToken);

        Assert.Equal(new[] { true, false }, store.ListedStates);
    }

    [Fact]
    public async Task DeactivateAsync_ShouldUseServerTimeAndActor()
    {
        var store = new FakeStore();
        var service = new InstitutionalDriverService(
            store,
            new FixedTimeProvider(FixedNow));

        var result = await service.DeactivateAsync(10, 7, TestContext.Current.CancellationToken);

        Assert.Equal(DeactivateInstitutionalDriverStatus.Success, result.Status);
        Assert.Equal(10, store.LastDeactivatedDriverId);
        Assert.Equal(7, store.LastActorUserId);
        Assert.Equal(FixedNow.UtcDateTime, store.LastOccurredAtUtc);
    }

    private sealed class FixedTimeProvider(DateTimeOffset now) : TimeProvider
    {
        public override DateTimeOffset GetUtcNow() => now;
    }

    private sealed class FakeStore : IInstitutionalDriverStore
    {
        public InstitutionalDriverStoreAuthorizationStatus? Refusal { get; init; }
        public InstitutionalDriverStoreReactivationStatus Reactivation { get; init; }
        public (int DriverId, bool Confirmed) LastReactivation { get; private set; }
        public List<bool> ListedStates { get; } = [];
        public int AuthorizeCalls { get; private set; }
        public InstitutionalDriverData? LastDriver { get; private set; }
        public int LastDeactivatedDriverId { get; private set; }
        public int LastActorUserId { get; private set; }
        public DateTime LastOccurredAtUtc { get; private set; }

        public Task<InstitutionalDriverStoreAuthorization> TryAuthorizeAsync(
            InstitutionalDriverData driver,
            int actorUserId,
            DateTime occurredAtUtc,
            CancellationToken cancellationToken)
        {
            AuthorizeCalls++;
            LastDriver = driver;
            LastActorUserId = actorUserId;
            LastOccurredAtUtc = occurredAtUtc;

            if (Refusal is { } refusal)
            {
                return Task.FromResult(new InstitutionalDriverStoreAuthorization(refusal, null));
            }

            return Task.FromResult(new InstitutionalDriverStoreAuthorization(
                InstitutionalDriverStoreAuthorizationStatus.Success,
                new InstitutionalDriverRecord(
                    1,
                    2,
                    driver.Name,
                    occurredAtUtc,
                    actorUserId,
                    null,
                    null)));
        }

        public Task<IReadOnlyList<InstitutionalDriverRecord>> ListAsync(
            bool active,
            CancellationToken cancellationToken)
        {
            ListedStates.Add(active);
            return Task.FromResult<IReadOnlyList<InstitutionalDriverRecord>>([]);
        }

        public Task<InstitutionalDriverStoreReactivationStatus> TryReactivateAsync(
            int driverId,
            bool confirmPossibleDuplicate,
            int actorUserId,
            DateTime occurredAtUtc,
            CancellationToken cancellationToken)
        {
            LastReactivation = (driverId, confirmPossibleDuplicate);
            LastActorUserId = actorUserId;
            LastOccurredAtUtc = occurredAtUtc;
            return Task.FromResult(Reactivation);
        }

        public Task<DeactivateInstitutionalDriverResult> TryDeactivateAsync(
            int driverId,
            int actorUserId,
            DateTime occurredAtUtc,
            CancellationToken cancellationToken)
        {
            LastDeactivatedDriverId = driverId;
            LastActorUserId = actorUserId;
            LastOccurredAtUtc = occurredAtUtc;

            return Task.FromResult(new DeactivateInstitutionalDriverResult(
                DeactivateInstitutionalDriverStatus.Success));
        }
    }
}
