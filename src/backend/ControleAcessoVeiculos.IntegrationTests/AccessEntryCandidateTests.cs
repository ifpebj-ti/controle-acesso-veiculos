using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using ControleAcessoVeiculos.Application.AccessRecords;
using ControleAcessoVeiculos.Application.Authentication;
using ControleAcessoVeiculos.Application.Authorization;
using ControleAcessoVeiculos.Application.CampusDrivers;
using ControleAcessoVeiculos.Domain.Entities;
using ControleAcessoVeiculos.Domain.Enums;
using ControleAcessoVeiculos.Infrastructure.Data;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;

namespace ControleAcessoVeiculos.IntegrationTests;

[Collection(IntegrationTestCollection.Name)]
public sealed class AccessEntryCandidateTests(ApiFactory factory)
{
    private const string Password = "Test-only-password-123!";

    [Fact]
    public async Task SelectionUsesCanonicalDataAndRefusesAnIncompatiblePair()
    {
        var email = await CreateUserAsync(ProfileNames.Doorman);
        using var client = factory.CreateClient();
        await AuthenticateClientAsync(client, email);
        var suffix = Guid.NewGuid().ToString("N");
        var eligible = await CreateCandidateAsync(
            $"Condutor recorrente {suffix}",
            TestPlate.From(suffix),
            $"DOC{suffix[..12]}",
            $"candidate-{suffix}@example.test");
        var institutional = await CreateCandidateAsync(
            $"Condutor recorrente {suffix}",
            TestPlate.From($"I{suffix}"),
            $"INS{suffix[..12]}",
            $"institutional-{suffix}@example.test",
            isInstitutional: true);

        var entryResponse = await client.PostAsJsonAsync("/access-records/entries", new
        {
            driverName = "Nome adulterado pelo cliente",
            plate = "ZZZ9Z99",
            objective = "Atendimento",
            categoryName = AccessCategoryNames.Visitor,
            vehicleType = "Caminhão",
            vehicleId = eligible.VehicleId,
            personId = eligible.PersonId
        }, cancellationToken: TestContext.Current.CancellationToken);
        var entry = await entryResponse.Content.ReadFromJsonAsync<AccessRecordResponse>(cancellationToken: TestContext.Current.CancellationToken);

        Assert.Equal(HttpStatusCode.Created, entryResponse.StatusCode);
        Assert.NotNull(entry);
        Assert.Equal(eligible.VehicleId, entry.VehicleId);
        Assert.Equal(eligible.PersonId, entry.PersonId);
        Assert.Equal(eligible.Plate, entry.Plate);
        Assert.Equal(eligible.DriverName, entry.DriverName);

        using var scope = factory.Services.CreateScope();
        var dbContext = scope.ServiceProvider.GetRequiredService<ControleAcessoVeiculosDbContext>();
        Assert.False(await dbContext.Veiculos.AnyAsync(item => item.Placa == "ZZZ9Z99", cancellationToken: TestContext.Current.CancellationToken));
        Assert.False(await dbContext.Pessoas.AnyAsync(item => item.Nome == "Nome adulterado pelo cliente", cancellationToken: TestContext.Current.CancellationToken));

        var incompatibleResponse = await client.PostAsJsonAsync("/access-records/entries", new
        {
            driverName = eligible.DriverName,
            plate = eligible.Plate,
            objective = "Atendimento",
            categoryName = AccessCategoryNames.Visitor,
            vehicleId = eligible.VehicleId,
            personId = institutional.PersonId
        }, cancellationToken: TestContext.Current.CancellationToken);
        var incompatibleBody = await incompatibleResponse.Content
            .ReadFromJsonAsync<ConflictResponse>(cancellationToken: TestContext.Current.CancellationToken);

        await ConflictAssert.HasCodeAsync(incompatibleResponse, "entry_selection_unavailable");
        Assert.NotNull(incompatibleBody);
        Assert.Equal(
            "O veículo ou condutor selecionado não está mais disponível.",
            Assert.Single(incompatibleBody.Errors["accessRecord"]));
    }

    [Fact]
    public async Task SuggestionsAreLimitedToTenItems()
    {
        var email = await CreateUserAsync(ProfileNames.SecurityGuard);
        using var client = factory.CreateClient();
        await AuthenticateClientAsync(client, email);
        var marker = Guid.NewGuid().ToString("N")[..10];

        for (var index = 0; index < 11; index++)
        {
            await CreateCandidateAsync(
                $"Busca limitada {marker} {index}",
                TestPlate.From($"{index:D2}{marker}"),
                $"LIM{marker}{index:D2}",
                null,
                birthDate: new DateOnly(1990, 1, 1));
        }

        var response = await client.GetAsync($"/access-records/entry-suggestions?query={marker}", TestContext.Current.CancellationToken);
        var raw = await response.Content.ReadAsStringAsync(TestContext.Current.CancellationToken);
        var suggestions = await response.Content.ReadFromJsonAsync<List<EntrySuggestion>>(TestContext.Current.CancellationToken);

        Assert.NotNull(suggestions);
        Assert.Equal(10, suggestions.Count);
        Assert.DoesNotContain($"LIM{marker}", raw, StringComparison.Ordinal);
        Assert.Equal(
            HttpStatusCode.BadRequest,
            (await client.GetAsync("/access-records/entry-suggestions?query=AB", TestContext.Current.CancellationToken)).StatusCode);
        Assert.Equal(
            HttpStatusCode.NotFound,
            (await client.GetAsync($"/access-records/entry-candidates?query={marker}", TestContext.Current.CancellationToken)).StatusCode);
    }

    [Fact]
    public async Task ConcurrentEntriesForSelectedCandidateCreateOnlyOneOpenAccess()
    {
        var email = await CreateUserAsync(ProfileNames.Doorman);
        using var client = factory.CreateClient();
        await AuthenticateClientAsync(client, email);
        var suffix = Guid.NewGuid().ToString("N");
        var candidate = await CreateCandidateAsync(
            $"Condutor concorrente {suffix}",
            TestPlate.From(suffix),
            $"CON{suffix[..12]}",
            null);
        var request = new
        {
            driverName = candidate.DriverName,
            plate = candidate.Plate,
            objective = "Atendimento",
            categoryName = AccessCategoryNames.Visitor,
            vehicleId = candidate.VehicleId,
            personId = candidate.PersonId
        };

        var responses = await Task.WhenAll(
            client.PostAsJsonAsync(
                "/access-records/entries",
                request,
                TestContext.Current.CancellationToken),
            client.PostAsJsonAsync(
                "/access-records/entries",
                request,
                TestContext.Current.CancellationToken));

        Assert.Single(responses, item => item.StatusCode == HttpStatusCode.Created);
        await ConflictAssert.HasCodeAsync(
            Assert.Single(responses, item => item.StatusCode == HttpStatusCode.Conflict),
            "vehicle_has_open_access");

        using var scope = factory.Services.CreateScope();
        var dbContext = scope.ServiceProvider.GetRequiredService<ControleAcessoVeiculosDbContext>();
        Assert.Equal(
            1,
            await dbContext.RegistrosAcesso.CountAsync(item =>
                item.VeiculoId == candidate.VehicleId &&
                item.DataHoraSaida == null, cancellationToken: TestContext.Current.CancellationToken));
    }

    [Theory]
    [InlineData(2, 59, false)]
    [InlineData(3, 0, true)]
    public async Task SuggestionsUseLocalMidnightForBirthdayAndRelationshipDates(
        int utcHour, int minute, bool afterMidnight)
    {
        var ct = TestContext.Current.CancellationToken;
        var now = new DateTimeOffset(2026, 8, 28, utcHour, minute, 0, TimeSpan.Zero);
        var birthday = new DateOnly(2026, 8, 28);
        var marker = Guid.NewGuid().ToString("N");
        await CreateUserAsync(ProfileNames.Doorman);
        async Task<CandidateSeed> Seed(DateOnly? birth = null, DateOnly? start = null, DateOnly? end = null)
        {
            var suffix = Guid.NewGuid().ToString("N");
            return await CreateCandidateAsync($"QA {marker}", TestPlate.From(suffix), $"DOC{suffix[..12]}", null,
                relationshipStart: start ?? birthday.AddDays(-30), relationshipEnd: end,
                birthDate: birth ?? new DateOnly(1990, 1, 1));
        }

        var turningEighteen = await Seed(birth: birthday.AddYears(-18));
        var underage = await Seed(birth: birthday.AddYears(-18).AddDays(1));
        var adult = await Seed();
        var starting = await Seed(start: birthday);
        var ending = await Seed(end: birthday.AddDays(-1));

        using var scope = factory.Services.CreateScope();
        var service = new CampusDriverService(scope.ServiceProvider.GetRequiredService<ICampusDriverStore>(),
            new FixedClock(now), TimeZoneInfo.FindSystemTimeZoneById("America/Recife"));
        var ids = (await service.SuggestAsync(marker, 1, ct)).Select(x => x.PersonId).ToHashSet();

        Assert.Contains(adult.PersonId, ids);
        Assert.DoesNotContain(underage.PersonId, ids);
        Assert.Equal(afterMidnight, ids.Contains(turningEighteen.PersonId));
        Assert.Equal(afterMidnight, ids.Contains(starting.PersonId));
        Assert.Equal(!afterMidnight, ids.Contains(ending.PersonId));
    }

    private sealed class FixedClock(DateTimeOffset now) : TimeProvider
    {
        public override DateTimeOffset GetUtcNow() => now;
    }

    private async Task<string> CreateUserAsync(string profileName)
    {
        using var scope = factory.Services.CreateScope();
        var dbContext = scope.ServiceProvider.GetRequiredService<ControleAcessoVeiculosDbContext>();
        var passwordHasher = scope.ServiceProvider.GetRequiredService<IPasswordHashService>();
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

        var person = new Pessoa($"Pessoa de teste {suffix}");
        dbContext.Pessoas.Add(person);
        await dbContext.SaveChangesAsync();
        var email = $"candidate-user-{suffix}@example.test";
        dbContext.Usuarios.Add(new Usuario(
            email,
            passwordHasher.Hash(Password),
            person.Id,
            profile.Id));
        await dbContext.SaveChangesAsync();
        return email;
    }

    private DateOnly InstitutionalToday()
    {
        var clock = factory.Services.GetRequiredService<TimeProvider>();
        var zone = factory.Services.GetRequiredService<TimeZoneInfo>();
        return DateOnly.FromDateTime(TimeZoneInfo.ConvertTime(clock.GetUtcNow(), zone).DateTime);
    }

    private async Task<CandidateSeed> CreateCandidateAsync(
        string driverName,
        string plate,
        string documentNumber,
        string? email,
        bool isInstitutional = false,
        DateOnly? relationshipEnd = null,
        DateOnly? relationshipStart = null,
        DateOnly? birthDate = null)
    {
        using var scope = factory.Services.CreateScope();
        var dbContext = scope.ServiceProvider.GetRequiredService<ControleAcessoVeiculosDbContext>();
        var person = new Pessoa(driverName, "ID", documentNumber, email: email);
        var vehicle = new Veiculo(
            plate,
            "Automóvel",
            identificacaoVeiculo: null,
            ehInstitucional: isInstitutional,
            marca: "Marca fictícia",
            modelo: "Modelo fictício",
            cor: "Prata");
        dbContext.AddRange(person, vehicle);
        if (birthDate is { } birth)
        {
            // The later reference date also allows an underage person, whom the search must leave out.
            person.CadastrarCondutorCampus("Aluno", birth, await dbContext.Usuarios.MaxAsync(user => user.Id),
                DateTime.UtcNow, birth.AddYears(40));
        }
        await dbContext.SaveChangesAsync();
        dbContext.PessoasVeiculos.Add(new PessoaVeiculo(
            person.Id,
            vehicle.Id,
            "Condutor",
            relationshipStart ?? InstitutionalToday().AddDays(-30),
            relationshipEnd));
        await dbContext.SaveChangesAsync();

        return new CandidateSeed(
            vehicle.Id,
            person.Id,
            vehicle.Placa!,
            person.Nome,
            documentNumber,
            email);
    }

    private static async Task AuthenticateClientAsync(HttpClient client, string email)
    {
        var login = await client.PostAsJsonAsync(
            "/auth/login",
            new { email, password = Password });
        var body = await login.Content.ReadFromJsonAsync<LoginResponse>();
        login.EnsureSuccessStatusCode();
        Assert.NotNull(body);
        client.DefaultRequestHeaders.Authorization =
            new AuthenticationHeaderValue("Bearer", body.AccessToken);
    }

    private sealed record CandidateSeed(
        int VehicleId,
        int PersonId,
        string Plate,
        string DriverName,
        string DocumentNumber,
        string? Email);

    private sealed record AccessRecordResponse(
        int Id,
        int VehicleId,
        string Plate,
        int PersonId,
        string DriverName);

    private sealed record ConflictResponse(Dictionary<string, string[]> Errors);

    private sealed record LoginResponse(string AccessToken, DateTime ExpiresAtUtc);
}
