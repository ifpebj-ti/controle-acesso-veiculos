using ControleAcessoVeiculos.Application.VehicleTypes;

namespace ControleAcessoVeiculos.Application.Tests;

public sealed class VehicleTypeCorrectionServiceTests
{
    private const string Reason = "Tipo informado errado na entrada";

    private static readonly DateTimeOffset FixedNow = new(2026, 12, 26, 12, 30, 0, TimeSpan.Zero);

    [Theory]
    [InlineData("Van", null, Reason, "vehicleType")]
    [InlineData("Van", "Auto\nmóvel", Reason, "vehicleType")]
    [InlineData("Van", "xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx", Reason, "vehicleType")]
    [InlineData("Van", " Van ", Reason, "vehicleType")]
    [InlineData("Van", "Automóvel", null, "reason")]
    [InlineData("Van", "Automóvel", "  curto   ", "reason")]
    public async Task CorrectAsync_ShouldValidateBeforeCallingStore(
        string current, string? type, string? reason, string expectedKey)
    {
        var store = new FakeStore();

        var result = await CreateService(store).CorrectAsync(
            10, new(current, type, reason), 7, TestContext.Current.CancellationToken);

        Assert.Equal(VehicleTypeCorrectionStatus.Invalid, result.Status);
        Assert.Equal(expectedKey, Assert.Single(result.Errors).Key);
        Assert.Null(store.Received);
    }

    [Theory]
    [InlineData(" Van ", "Van")]
    [InlineData(" ", null)]
    [InlineData(null, null)]
    public async Task CorrectAsync_ShouldNormalizeAndUseServerTime(string? current, string? expectedCurrent)
    {
        var store = new FakeStore();

        var result = await CreateService(store).CorrectAsync(
            10, new(current, " Automóvel ", $" {Reason} "), 7, TestContext.Current.CancellationToken);

        Assert.Equal(VehicleTypeCorrectionStatus.Success, result.Status);
        Assert.Equal(new VehicleTypeRecord(10, "Automóvel"), result.Vehicle);
        Assert.Equal((10, expectedCurrent, "Automóvel", Reason, 7, FixedNow.UtcDateTime), store.Received);
    }

    [Theory]
    [InlineData(VehicleTypeCorrectionStoreStatus.NotFound, VehicleTypeCorrectionStatus.NotFound, null)]
    [InlineData(VehicleTypeCorrectionStoreStatus.FleetVehicle, VehicleTypeCorrectionStatus.Conflict, "vehicle")]
    [InlineData(VehicleTypeCorrectionStoreStatus.OccupiesTypeQuota, VehicleTypeCorrectionStatus.Conflict, "vehicle")]
    [InlineData(VehicleTypeCorrectionStoreStatus.StaleType, VehicleTypeCorrectionStatus.Conflict, "currentVehicleType")]
    public async Task CorrectAsync_ShouldExplainEachRefusal(
        VehicleTypeCorrectionStoreStatus stored, VehicleTypeCorrectionStatus expected, string? expectedKey)
    {
        var result = await CreateService(new FakeStore { Status = stored }).CorrectAsync(
            10, new("Van", "Automóvel", Reason), 7, TestContext.Current.CancellationToken);

        Assert.Equal(expected, result.Status);
        Assert.Null(result.Vehicle);
        Assert.Equal(expectedKey, result.Errors.Keys.SingleOrDefault());
    }

    private static VehicleTypeCorrectionService CreateService(FakeStore store) =>
        new(store, new FixedTimeProvider(FixedNow));

    private sealed class FixedTimeProvider(DateTimeOffset now) : TimeProvider
    {
        public override DateTimeOffset GetUtcNow() => now;
    }

    private sealed class FakeStore : IVehicleTypeCorrectionStore
    {
        public VehicleTypeCorrectionStoreStatus Status { get; init; }
        public (int, string?, string, string, int, DateTime)? Received { get; private set; }

        public Task<VehicleTypeCorrectionStoreStatus> TryCorrectAsync(
            int vehicleId,
            string? expectedType,
            string newType,
            string reason,
            int actorUserId,
            DateTime correctedAtUtc,
            CancellationToken cancellationToken)
        {
            Received = (vehicleId, expectedType, newType, reason, actorUserId, correctedAtUtc);
            return Task.FromResult(Status);
        }
    }
}
