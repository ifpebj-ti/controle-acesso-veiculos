using ControleAcessoVeiculos.Application.CampusDrivers;

namespace ControleAcessoVeiculos.Application.Tests;

public sealed class CampusDriverServiceTests
{
    [Theory]
    [InlineData("2026-11-13T02:59:59Z", "2026-11-12", "2026-11-12T03:00:00Z", "2026-11-13T03:00:00Z")]
    [InlineData("2026-11-13T03:00:00Z", "2026-11-13", "2026-11-13T03:00:00Z", "2026-11-14T03:00:00Z")]
    public void UsesInstitutionalMidnightNotRollingTwentyFourHours(string now, string day, string from, string until)
    {
        var service = Create(new StubStore(), now);
        var window = service.CurrentWindow();
        Assert.Equal(DateOnly.Parse(day), window.Today);
        Assert.Equal(DateTime.Parse(from).ToUniversalTime(), window.FromUtc);
        Assert.Equal(DateTime.Parse(until).ToUniversalTime(), window.ToExclusiveUtc);
    }

    [Theory]
    [InlineData("2008-11-13", true, "birthDate")]
    [InlineData("2008-11-12", false, "birthDateConfirmed")]
    public async Task RejectsUnconfirmedOrUnderageBeforePersistence(string birth, bool confirmed, string field)
    {
        var store = new StubStore();
        var service = Create(store, "2026-11-13T02:00:00Z");
        var result = await service.RegisterAsync(new("Pessoa Fictícia", "Aluno", DateOnly.Parse(birth),
            confirmed, "ABC1D23", "Automóvel"), 42, TestContext.Current.CancellationToken);
        Assert.Equal(CampusDriverStatus.Invalid, result.Status);
        Assert.Contains(field, result.Errors.Keys);
        Assert.False(store.Called);
    }

    [Fact]
    public async Task RejectsAnEmptyRequestKeyBeforePersistence()
    {
        var store = new StubStore();
        var result = await Create(store, "2026-11-13T02:00:00Z").RegisterAsync(
            new("Pessoa Fictícia", "Aluno", new(1990, 1, 1), true, "ABC1D23", "Automóvel", RequestKey: Guid.Empty),
            42, TestContext.Current.CancellationToken);
        Assert.Equal(CampusDriverStatus.Invalid, result.Status);
        Assert.Equal("requestKey", Assert.Single(result.Errors).Key);
        Assert.False(store.Called);
    }

    [Theory]
    [InlineData("  José  ", "")]
    [InlineData("J-O", "")]
    [InlineData("a+b.c", "")]
    [InlineData("---", "")]
    [InlineData("123", "")]
    [InlineData("abcd", "")]
    [InlineData("ABC1D2F", "")]
    [InlineData("abc-12345", "")]
    [InlineData("a b c", "ABC")]
    [InlineData("abc-1d", "ABC1D")]
    [InlineData("abc1d23", "ABC1D23")]
    [InlineData("abc-1234", "ABC1234")]
    public async Task SuggestPreservesNameAndUsesOnlyValidPlatePrefixes(string query, string prefix)
    {
        var store = new StubStore();
        var service = Create(store, "2026-11-13T02:59:59Z");
        await service.SuggestAsync(query, 42, TestContext.Current.CancellationToken);
        Assert.Equal((query.Trim(), prefix, 42, service.CurrentWindow()), store.Search);
    }

    private static CampusDriverService Create(StubStore store, string now) =>
        new(store, new FrozenClock(DateTimeOffset.Parse(now)), TimeZoneInfo.FindSystemTimeZoneById("America/Recife"));
    private sealed class FrozenClock(DateTimeOffset now) : TimeProvider
    {
        public override DateTimeOffset GetUtcNow() => now;
    }
    private sealed class StubStore : ICampusDriverStore
    {
        public bool Called { get; private set; }
        public Task<CampusDriverResult> RegisterAsync(RegisterCampusDriverCommand command, int actorId, DateTime nowUtc, DateOnly today, CancellationToken ct)
        {
            Called = true;
            throw new InvalidOperationException("Validation should prevent persistence in these cases.");
        }
        public Task<CampusDriverResult> AddVehicleAsync(int personId, AddCampusDriverVehicleCommand command, int actorId, DateTime nowUtc, DateOnly today, CancellationToken ct) => throw new NotSupportedException();
        public Task<bool> DeactivateAsync(int personId, int actorId, DateTime nowUtc, CancellationToken ct) => throw new NotSupportedException();
        public Task<CampusDriverPage> SearchAsync(string? query, int page, int pageSize, bool includeInactive, CancellationToken ct) => throw new NotSupportedException();
        public (string Query, string Prefix, int Actor, EntrySuggestionWindow Window) Search { get; private set; }
        public Task<IReadOnlyList<EntrySuggestion>> SuggestAsync(string query, string platePrefix,
            int actorId, EntrySuggestionWindow window, CancellationToken ct)
        {
            Search = (query, platePrefix, actorId, window);
            return Task.FromResult<IReadOnlyList<EntrySuggestion>>([]);
        }
    }
}
