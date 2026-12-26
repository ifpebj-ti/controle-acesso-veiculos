using ControleAcessoVeiculos.Domain.Policies;

namespace ControleAcessoVeiculos.Domain.Tests;

public sealed class EventOccupancyPolicyTests
{
    private static readonly DateTime Base = new(2026, 12, 25, 12, 0, 0, DateTimeKind.Utc);

    [Fact]
    public void ConsecutiveStaysOccupyOneSlot() =>
        Assert.Equal(1, Maximum(10, 40, Stay(5, 20), Stay(20, 30), Stay(30, 50)));

    [Fact]
    public void OverlappingStaysAreCountedTogether() =>
        Assert.Equal(2, Maximum(10, 40, Stay(5, 20), Stay(15, 30), Stay(30, 50)));

    [Fact]
    public void StaysTouchingOnlyTheIntervalLimitsAreIgnored() =>
        Assert.Equal(0, Maximum(10, 40, Stay(0, 10), Stay(40, 50), Stay(40, null), Stay(20, 20)));

    [Fact]
    public void OverlapOutsideTheIntervalIsIgnored() =>
        Assert.Equal(1, Maximum(10, 40, Stay(0, 15), Stay(0, 9), Stay(35, 60), Stay(45, 60)));

    [Fact]
    public void OpenStaysAndOpenIntervalHaveNoEnd() =>
        Assert.Equal(2, Maximum(10, null, Stay(0, null), Stay(500, 600), Stay(700, null)));

    [Fact]
    public void InstantIntervalCountsWhoIsPresentAtThatMoment() =>
        Assert.Equal(2, Maximum(10, 10, Stay(0, 10), Stay(10, 20), Stay(5, null), Stay(11, 20)));

    private static int Maximum(int start, int? end, params EventStay[] stays) =>
        EventOccupancyPolicy.MaximumSimultaneous(stays, At(start), end is { } value ? At(value) : null);

    private static EventStay Stay(int start, int? end) =>
        new(At(start), end is { } value ? At(value) : null);

    private static DateTime At(int minutes) => Base.AddMinutes(minutes);
}
