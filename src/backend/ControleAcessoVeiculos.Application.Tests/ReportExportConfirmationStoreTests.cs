using ControleAcessoVeiculos.Application.AdministrativeReports;

namespace ControleAcessoVeiculos.Application.Tests;

public sealed class ReportExportConfirmationStoreTests
{
    private readonly AdjustableClock clock = new();

    [Fact]
    public void FullStoreDropsTheConfirmationClosestToExpiring()
    {
        var store = new ReportExportConfirmationStore(clock);
        var first = store.Begin(Session(1), Request());
        clock.Now += TimeSpan.FromSeconds(1);
        for (var userId = 2; userId <= ReportExportConfirmationStore.Capacity; userId++)
        {
            store.Begin(Session(userId), Request());
        }

        Assert.NotNull(store.Find(first.Id));
        store.Begin(Session(ReportExportConfirmationStore.Capacity + 1), Request());

        Assert.Null(store.Find(first.Id));
        Assert.NotNull(store.Find(Session(2)));
    }

    [Fact]
    public void NewPassReplacesThePreviousOneOfTheSession()
    {
        var store = new ReportExportConfirmationStore(clock);
        var first = store.Begin(Session(1), Request());
        var second = store.Begin(Session(1), Request());

        Assert.NotEqual(first.Id, second.Id);
        Assert.Equal(
            ReportExportConfirmationState.Expired,
            store.Resolve(first.Id, ReportExportConfirmationState.Confirmed));
        Assert.Equal(ReportExportConfirmationState.Pending, store.Find(Session(1))!.State);
    }

    [Fact]
    public void FirstAnswerWinsAndOldEntriesAreRemoved()
    {
        var store = new ReportExportConfirmationStore(clock);
        var confirmation = store.Begin(Session(1), Request());
        Assert.True(store.TryClaimAnswer(confirmation.Id));
        store.Resolve(confirmation.Id, ReportExportConfirmationState.WrongAccount);

        Assert.False(store.TryClaimAnswer(confirmation.Id));
        Assert.Equal(
            ReportExportConfirmationState.Expired,
            store.Resolve(confirmation.Id, ReportExportConfirmationState.Confirmed));
        Assert.Equal(ReportExportConfirmationState.WrongAccount, store.Consume(Session(1), Request()));

        clock.Now += TimeSpan.FromMinutes(30);
        store.Begin(Session(2), Request());
        Assert.Null(store.Find(Session(1)));
    }

    [Fact]
    public void AnswerClaimedInTimeIsKeptWhenTheDeadlinePassesDuringTheAudit()
    {
        var store = new ReportExportConfirmationStore(clock);
        var confirmation = store.Begin(Session(1), Request());
        Assert.True(store.TryClaimAnswer(confirmation.Id));
        Assert.False(store.TryClaimAnswer(confirmation.Id));

        clock.Now += ReportExportConfirmationStore.PassLifetime;

        Assert.Equal(
            ReportExportConfirmationState.Confirmed,
            store.Resolve(confirmation.Id, ReportExportConfirmationState.Confirmed));
        Assert.Equal(ReportExportConfirmationState.Confirmed, store.Consume(Session(1), Request()));
    }

    [Fact]
    public void LateAnswerIsNotClaimed()
    {
        var store = new ReportExportConfirmationStore(clock);
        var confirmation = store.Begin(Session(1), Request());

        clock.Now += ReportExportConfirmationStore.PassLifetime;

        Assert.False(store.TryClaimAnswer(confirmation.Id));
        Assert.Equal(
            ReportExportConfirmationState.Expired,
            store.Resolve(confirmation.Id, ReportExportConfirmationState.Confirmed));
    }

    private static ReportExportSession Session(int userId) => new(userId, 1, Guid.Empty);

    private static ReportExportRequest Request() =>
        new("VehicleMovements", new(new(2026, 10, 1), new(2026, 10, 1), DateTime.UnixEpoch, DateTime.UnixEpoch,
            null, null, null, null, null, 1, 1000));

    private sealed class AdjustableClock : TimeProvider
    {
        public DateTimeOffset Now { get; set; } = new(2026, 10, 1, 12, 0, 0, TimeSpan.Zero);

        public override DateTimeOffset GetUtcNow() => Now;
    }
}
