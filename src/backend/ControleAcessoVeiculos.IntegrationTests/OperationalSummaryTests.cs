using System.Data.Common;
using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using ControleAcessoVeiculos.Application.Authentication;
using ControleAcessoVeiculos.Application.Authorization;
using ControleAcessoVeiculos.Application.OperationalSummaries;
using ControleAcessoVeiculos.Domain.Entities;
using ControleAcessoVeiculos.Domain.Enums;
using ControleAcessoVeiculos.Infrastructure.Data;
using ControleAcessoVeiculos.Infrastructure.OperationalSummaries;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Diagnostics;
using Microsoft.Extensions.DependencyInjection;

namespace ControleAcessoVeiculos.IntegrationTests;

[Collection(IntegrationTestCollection.Name)]
public sealed class OperationalSummaryTests(ApiFactory factory)
{
    private const string Password = "Test-only-password-123!";

    [Theory]
    [InlineData("0001-01-01")]
    [InlineData("0001-01-13")]
    [InlineData("9999-12-31")]
    public async Task UnsupportedDatesReturnValidationProblem(string date)
    {
        using var client = await CreateAuthenticatedClientAsync(ProfileNames.Administrator);
        using var response = await client.GetAsync($"/operations/daily-summary?date={date}", TestContext.Current.CancellationToken);
        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        Assert.Equal("application/problem+json", response.Content.Headers.ContentType?.MediaType);
        using var body = System.Text.Json.JsonDocument.Parse(await response.Content.ReadAsStringAsync(TestContext.Current.CancellationToken));
        Assert.True(body.RootElement.GetProperty("errors").TryGetProperty("date", out _));
    }

    [Theory]
    [InlineData(ProfileNames.Doorman)]
    [InlineData(ProfileNames.SecurityGuard)]
    [InlineData(ProfileNames.TransportationDepartment)]
    [InlineData(ProfileNames.Administrator)]
    public async Task OperationalProfilesCanReadDailySummary(string profileName)
    {
        using var client = await CreateAuthenticatedClientAsync(profileName);

        var response = await client.GetAsync("/operations/daily-summary?date=2099-01-15", TestContext.Current.CancellationToken);

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        var summary = await response.Content.ReadFromJsonAsync<DailySummaryResponse>(
            cancellationToken: TestContext.Current.CancellationToken);
        Assert.NotNull(summary);
        Assert.Null(summary.InstitutionalUsages.AverageCompletedUsageSeconds);
    }

    [Fact]
    public async Task AnonymousAndUnrelatedProfilesCannotReadDailySummary()
    {
        using var anonymousClient = factory.CreateClient();
        Assert.Equal(
            HttpStatusCode.Unauthorized,
            (await anonymousClient.GetAsync("/operations/daily-summary", TestContext.Current.CancellationToken)).StatusCode);

        using var unrelatedClient = await CreateAuthenticatedClientAsync(
            $"PerfilSemResumo{Guid.NewGuid():N}");
        Assert.Equal(
            HttpStatusCode.Forbidden,
            (await unrelatedClient.GetAsync("/operations/daily-summary", TestContext.Current.CancellationToken)).StatusCode);
    }

    [Fact]
    public async Task SummaryUsesLocalDayBoundariesAndCountsCarryOverRecords()
    {
        var (actorUserId, email) = await CreateUserAsync(
            ProfileNames.Administrator,
            Password);
        // Keep this scenario before records created with the current clock by other
        // tests sharing the same PostgreSQL fixture and after Recife's historical
        // daylight-saving rules stopped applying.
        var localDate = new DateOnly(2010, 1, 15);
        var periodStartUtc = new DateTime(2010, 1, 15, 3, 0, 0, DateTimeKind.Utc);
        var periodEndUtc = periodStartUtc.AddDays(1);
        var sensitiveName = $"Pessoa Resumo {Guid.NewGuid():N}";
        await SeedSummaryRecordsAsync(
            actorUserId,
            sensitiveName,
            periodStartUtc,
            periodEndUtc);

        using var client = factory.CreateClient();
        await AuthenticateClientAsync(client, email, Password);
        var response = await client.GetAsync($"/operations/daily-summary?date={localDate:yyyy-MM-dd}", TestContext.Current.CancellationToken);
        var body = await response.Content.ReadAsStringAsync(TestContext.Current.CancellationToken);
        var summary = await response.Content.ReadFromJsonAsync<DailySummaryResponse>(cancellationToken: TestContext.Current.CancellationToken);

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        Assert.NotNull(summary);
        Assert.Equal(localDate, summary.LocalDate);
        Assert.Equal("America/Recife", summary.TimeZoneId);
        Assert.Equal(periodStartUtc, summary.PeriodStartUtc);
        Assert.Equal(periodEndUtc, summary.PeriodEndUtcExclusive);
        Assert.Equal(new DailyTotals(3, 2, 2, 3, 3), summary.GeneralAccess);
        Assert.Equal(new InstitutionalTotals(2, 2, 2, 2, 10_800.5), summary.InstitutionalUsages);
        Assert.Equal(new EventTotals(3, 2), summary.EventAccess);
        Assert.Equal(24, summary.HourlyAccess.Count);
        Assert.Equal(new HourlyTotals(1, 1, 0), summary.HourlyAccess[1]);
        Assert.Equal(new HourlyTotals(2, 1, 0), summary.HourlyAccess[2]);
        Assert.Equal(new HourlyTotals(3, 1, 0), summary.HourlyAccess[3]);
        Assert.Equal(new HourlyTotals(7, 0, 1), summary.HourlyAccess[7]);
        Assert.Equal(new HourlyTotals(9, 0, 1), summary.HourlyAccess[9]);
        Assert.Contains(
            summary.AccessCategories,
            item => item.Label.StartsWith("Resumo ", StringComparison.Ordinal) &&
                item.Count == 3);
        Assert.Contains(
            summary.VehicleTypes,
            item => item.Label == "Automóvel" && item.Count == 3);
        Assert.Equal(14, summary.RecentDailyAccess.Count);
        Assert.Equal(
            new DailyTotalsByDate(new DateOnly(2010, 1, 13), 1, 0),
            summary.RecentDailyAccess[^3]);
        Assert.Equal(
            new DailyTotalsByDate(new DateOnly(2010, 1, 14), 2, 0),
            summary.RecentDailyAccess[^2]);
        Assert.Equal(
            new DailyTotalsByDate(new DateOnly(2010, 1, 15), 3, 2),
            summary.RecentDailyAccess[^1]);
        Assert.DoesNotContain(sensitiveName, body, StringComparison.OrdinalIgnoreCase);
        Assert.DoesNotContain("plate", body, StringComparison.OrdinalIgnoreCase);
        Assert.DoesNotContain("driver", body, StringComparison.OrdinalIgnoreCase);
    }

    [Fact]
    public async Task EveryNumberOfTheSummaryIsFromTheSameInstant()
    {
        var cancellationToken = TestContext.Current.CancellationToken;
        var (actorUserId, _) = await CreateUserAsync(ProfileNames.Administrator, Password);
        // A day of its own, before the records that other tests create now.
        var start = new DateTime(2011, 3, 10, 3, 0, 0, DateTimeKind.Utc);
        var criteria = new OperationalSummaryCriteria(start, start.AddDays(1), start.AddDays(-13));
        using var scope = factory.Services.CreateScope();
        var entries = scope.ServiceProvider.GetRequiredService<ControleAcessoVeiculosDbContext>();
        await AddEntryAsync();
        var betweenQueries = new AfterFirstQuery(AddEntryAsync);
        await using var dbContext = new ControleAcessoVeiculosDbContext(
            new DbContextOptionsBuilder<ControleAcessoVeiculosDbContext>()
                .UseNpgsql(entries.Database.GetConnectionString()).AddInterceptors(betweenQueries).Options);

        var summary = await new OperationalSummaryStore(dbContext).GetAsync(criteria, cancellationToken);

        Assert.True(betweenQueries.Ran);
        Assert.Equal(1, summary.GeneralAccess.Entries);
        Assert.Single(summary.Aggregates.SelectedDayEntryTimesUtc);
        Assert.Equal(1, summary.Aggregates.AccessCategories.Sum(item => item.Count));
        Assert.Equal(1, summary.Aggregates.VehicleTypes.Sum(item => item.Count));
        var next = await new OperationalSummaryStore(dbContext).GetAsync(criteria, cancellationToken);
        Assert.Equal(2, next.GeneralAccess.Entries);

        async Task AddEntryAsync()
        {
            var suffix = Guid.NewGuid().ToString("N")[..8].ToUpperInvariant();
            var person = new Pessoa($"Pessoa Resumo {suffix}");
            var category = new CategoriaAcesso($"Instante {suffix}");
            var vehicle = new Veiculo(TestPlate.From(suffix), "Automóvel", null, false);
            entries.AddRange(person, category, vehicle);
            await entries.SaveChangesAsync(cancellationToken);
            entries.Add(new RegistroAcesso(
                vehicle.Id, person.Id, category.Id, start.AddHours(8), "Teste de resumo diário", actorUserId));
            await entries.SaveChangesAsync(cancellationToken);
        }
    }

    [Fact]
    public async Task InvalidDateReturnsBadRequest()
    {
        using var client = await CreateAuthenticatedClientAsync(ProfileNames.Doorman);

        var response = await client.GetAsync("/operations/daily-summary?date=not-a-date", TestContext.Current.CancellationToken);

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
    }

    /// <summary>Runs once, when the first query of the summary has already been answered.</summary>
    private sealed class AfterFirstQuery(Func<Task> action) : DbCommandInterceptor
    {
        public bool Ran { get; private set; }

        public override async ValueTask<InterceptionResult> DataReaderClosingAsync(
            DbCommand command, DataReaderClosingEventData eventData, InterceptionResult result)
        {
            if (!Ran)
            {
                Ran = true;
                await action();
            }

            return result;
        }
    }

    private async Task SeedSummaryRecordsAsync(
        int actorUserId,
        string personName,
        DateTime periodStartUtc,
        DateTime periodEndUtc)
    {
        using var scope = factory.Services.CreateScope();
        var dbContext = scope.ServiceProvider
            .GetRequiredService<ControleAcessoVeiculosDbContext>();
        var suffix = Guid.NewGuid().ToString("N")[..5].ToUpperInvariant();
        var person = new Pessoa(personName);
        var category = new CategoriaAcesso($"Resumo {suffix}");
        dbContext.AddRange(person, category);
        await dbContext.SaveChangesAsync();

        var generalVehicles = Enumerable.Range(0, 9)
            .Select(index => new Veiculo(
                TestPlate.From($"GEN{index}{suffix}"),
                "Automóvel",
                null,
                false))
            .ToArray();
        var institutionalVehicles = Enumerable.Range(0, 5)
            .Select(index => new Veiculo(
                null,
                "Van",
                $"FROTA-{suffix}-{index}",
                true))
            .ToArray();
        var institutionalDrivers = institutionalVehicles
            .Select((_, index) => new Pessoa($"{personName} {index}"))
            .ToArray();
        dbContext.AddRange(generalVehicles);
        dbContext.AddRange(institutionalVehicles);
        dbContext.AddRange(institutionalDrivers);

        var eventOne = new EventoAcesso(
            $"Evento A {suffix}",
            "Responsável de Teste",
            "responsavel-a@example.test",
            periodStartUtc,
            periodEndUtc,
            "Área A",
            false,
            LocalEstacionamentoEvento.ADefinir,
            null,
            actorUserId,
            DateTime.UtcNow);
        var eventTwo = new EventoAcesso(
            $"Evento B {suffix}",
            "Responsável de Teste",
            "+55 81 99999-0000",
            periodStartUtc,
            periodEndUtc,
            "Área B",
            false,
            LocalEstacionamentoEvento.Externo,
            null,
            actorUserId,
            DateTime.UtcNow);
        dbContext.AddRange(eventOne, eventTwo);
        await dbContext.SaveChangesAsync();

        var ruleOne = new AutorizacaoVeiculoEvento(
            eventOne.Id,
            "AUTOMÓVEL",
            10);
        var ruleTwo = new AutorizacaoVeiculoEvento(
            eventTwo.Id,
            "AUTOMÓVEL",
            10);
        dbContext.AddRange(ruleOne, ruleTwo);
        await dbContext.SaveChangesAsync();

        var carryOverClosed = Access(
            generalVehicles[0],
            periodStartUtc.AddHours(-1));
        carryOverClosed.RegistrarSaida(periodStartUtc.AddHours(7), actorUserId);
        var dayClosed = Access(
            generalVehicles[1],
            periodStartUtc.AddHours(1),
            ruleOne.Id);
        dayClosed.RegistrarSaida(periodStartUtc.AddHours(9), actorUserId);
        var dayOpenFirstEvent = Access(
            generalVehicles[2],
            periodStartUtc.AddHours(2),
            ruleOne.Id);
        var dayOpenSecondEvent = Access(
            generalVehicles[3],
            periodStartUtc.AddHours(3),
            ruleTwo.Id);
        var carryOverOpen = Access(
            generalVehicles[4],
            periodStartUtc.AddDays(-1));
        var nextDay = Access(generalVehicles[5], periodEndUtc);
        var exceptionallyClosed = Access(
            generalVehicles[6],
            periodStartUtc.AddDays(-2));
        exceptionallyClosed.RegistrarEncerramentoExcepcional(
            MotivoEncerramentoExcepcional.RegistroDeSaidaOmitido,
            "Saída confirmada posteriormente pelo responsável operacional.",
            dataHoraSaidaObservada: null,
            dataHoraRegularizacao: periodStartUtc.AddHours(5),
            atualizadoPorId: actorUserId);
        var exitedBeforeAndRegularizedInTheDay = Access(
            generalVehicles[7],
            periodStartUtc.AddDays(-20));
        exitedBeforeAndRegularizedInTheDay.RegistrarEncerramentoExcepcional(
            MotivoEncerramentoExcepcional.RegistroDeSaidaOmitido,
            "Saída observada antes e regularizada no dia.",
            dataHoraSaidaObservada: periodStartUtc.AddDays(-20).AddHours(2),
            dataHoraRegularizacao: periodStartUtc.AddHours(6),
            atualizadoPorId: actorUserId);
        var closedLongBefore = Access(
            generalVehicles[8],
            periodStartUtc.AddDays(-20));
        closedLongBefore.RegistrarSaida(periodStartUtc.AddDays(-20).AddHours(1), actorUserId);
        dbContext.AddRange(
            carryOverClosed,
            dayClosed,
            dayOpenFirstEvent,
            dayOpenSecondEvent,
            carryOverOpen,
            nextDay,
            exceptionallyClosed,
            exitedBeforeAndRegularizedInTheDay,
            closedLongBefore);

        var institutionalCarryOverClosed = Usage(
            institutionalVehicles[0],
            institutionalDrivers[0],
            periodStartUtc.AddHours(-1));
        institutionalCarryOverClosed.RegistrarRetorno(
            periodStartUtc.AddHours(2),
            101,
            actorUserId);
        var institutionalDayClosed = Usage(
            institutionalVehicles[1],
            institutionalDrivers[1],
            periodStartUtc.AddHours(1));
        institutionalDayClosed.RegistrarRetorno(
            periodStartUtc.AddHours(4).AddSeconds(1),
            101,
            actorUserId);
        var institutionalDayOpen = Usage(
            institutionalVehicles[2],
            institutionalDrivers[2],
            periodStartUtc.AddHours(5));
        var institutionalCarryOverOpen = Usage(
            institutionalVehicles[3],
            institutionalDrivers[3],
            periodStartUtc.AddDays(-1));
        var institutionalNextDay = Usage(
            institutionalVehicles[4],
            institutionalDrivers[4],
            periodEndUtc);
        dbContext.AddRange(
            institutionalCarryOverClosed,
            institutionalDayClosed,
            institutionalDayOpen,
            institutionalCarryOverOpen,
            institutionalNextDay);

        await dbContext.SaveChangesAsync();

        RegistroAcesso Access(
            Veiculo vehicle,
            DateTime entryAtUtc,
            int? eventRuleId = null) =>
            new(
                vehicle.Id,
                person.Id,
                category.Id,
                entryAtUtc,
                "Teste de resumo diário",
                actorUserId,
                autorizacaoVeiculoEventoId: eventRuleId);

        UsoVeiculoInstitucional Usage(
            Veiculo vehicle,
            Pessoa driver,
            DateTime departureAtUtc) =>
            new(
                vehicle.Id,
                driver.Id,
                departureAtUtc,
                100,
                "Itinerário de teste",
                actorUserId);
    }

    private async Task<HttpClient> CreateAuthenticatedClientAsync(string profileName)
    {
        var (_, email) = await CreateUserAsync(profileName, Password);
        var client = factory.CreateClient();
        await AuthenticateClientAsync(client, email, Password);
        return client;
    }

    private async Task<(int UserId, string Email)> CreateUserAsync(
        string profileName,
        string password)
    {
        using var scope = factory.Services.CreateScope();
        var dbContext = scope.ServiceProvider
            .GetRequiredService<ControleAcessoVeiculosDbContext>();
        var passwordHasher = scope.ServiceProvider
            .GetRequiredService<IPasswordHashService>();
        var suffix = Guid.NewGuid().ToString("N");
        var profile = await dbContext.Perfis.SingleOrDefaultAsync(
            item => item.Nome == profileName);

        if (profile is null)
        {
            profile = new Perfil(
                profileName,
                "Perfil criado exclusivamente para teste de integração.");
            dbContext.Perfis.Add(profile);
        }

        var person = new Pessoa($"Usuário Resumo {suffix}");
        dbContext.Pessoas.Add(person);
        await dbContext.SaveChangesAsync();

        var email = $"summary-{suffix}@example.test";
        var user = new Usuario(
            email,
            passwordHasher.Hash(password),
            person.Id,
            profile.Id);
        dbContext.Usuarios.Add(user);
        await dbContext.SaveChangesAsync();
        return (user.Id, email);
    }

    private static async Task AuthenticateClientAsync(
        HttpClient client,
        string email,
        string password)
    {
        var login = await client.PostAsJsonAsync("/auth/login", new { email, password });
        var body = await login.Content.ReadFromJsonAsync<LoginResponse>();
        login.EnsureSuccessStatusCode();
        Assert.NotNull(body);
        client.DefaultRequestHeaders.Authorization =
            new AuthenticationHeaderValue("Bearer", body.AccessToken);
    }

    private sealed record LoginResponse(string AccessToken, DateTime ExpiresAtUtc);

    private sealed record DailySummaryResponse(
        DateOnly LocalDate,
        string TimeZoneId,
        DateTime PeriodStartUtc,
        DateTime PeriodEndUtcExclusive,
        DailyTotals GeneralAccess,
        InstitutionalTotals InstitutionalUsages,
        EventTotals EventAccess,
        IReadOnlyList<HourlyTotals> HourlyAccess,
        IReadOnlyList<NamedCount> AccessCategories,
        IReadOnlyList<NamedCount> VehicleTypes,
        IReadOnlyList<DailyTotalsByDate> RecentDailyAccess);

    private sealed record DailyTotals(
        int Entries,
        int Exits,
        int ExceptionalClosures,
        int OpenAtStart,
        int OpenAtEnd);

    private sealed record InstitutionalTotals(
        int Departures,
        int Returns,
        int OpenAtStart,
        int OpenAtEnd,
        double? AverageCompletedUsageSeconds);

    private sealed record EventTotals(int Entries, int EventsWithEntries);

    private sealed record HourlyTotals(int Hour, int Entries, int Exits);

    private sealed record NamedCount(string Label, int Count);

    private sealed record DailyTotalsByDate(
        DateOnly LocalDate,
        int Entries,
        int Exits);
}
