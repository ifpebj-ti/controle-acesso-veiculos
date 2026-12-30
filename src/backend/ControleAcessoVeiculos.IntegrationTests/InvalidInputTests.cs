using System.Net;
using System.Net.Http.Json;
using System.Text;
using System.Text.Json;
using ControleAcessoVeiculos.Application.AccessRecords;
using ControleAcessoVeiculos.Application.Authorization;
using ControleAcessoVeiculos.Domain.Entities;
using ControleAcessoVeiculos.Infrastructure.Data;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;

namespace ControleAcessoVeiculos.IntegrationTests;

[Collection(IntegrationTestCollection.Name)]
public sealed class InvalidInputTests(ApiFactory factory)
{
    private static CancellationToken Ct => TestContext.Current.CancellationToken;

    public static TheoryData<string, string, string> NullCharacterInQuery => new()
    {
        { ProfileNames.TransportationDepartment, "/reports/vehicle-movements?from=2026-12-01&to=2026-12-05&driverName=ab%00c", "driverName" },
        { ProfileNames.TransportationDepartment, "/reports/institutional-fleet?from=2026-12-01&to=2026-12-05&vehicleIdentification=%00", "vehicleIdentification" },
        { ProfileNames.TransportationDepartment, "/institutional-vehicle-usages/history?vehicleIdentification=ab%00c", "vehicleIdentification" },
        { ProfileNames.Doorman, "/access-records/history?driverName=ab%00c", "driverName" },
        { ProfileNames.Administrator, "/audits?entity=ab%00c", "entity" },
        { ProfileNames.Administrator, "/users?search=ab%00c", "search" }
    };

    [Theory]
    [MemberData(nameof(NullCharacterInQuery))]
    public async Task NullCharacterInTheQueryIsRefusedByField(string profile, string path, string field)
    {
        using var session = await TestSession.SignInAsync(factory, profile);
        await AssertInvalidAsync(await session.Client.GetAsync(path, Ct), field);
    }

    public static TheoryData<string, string, string, string> NullCharacterInBody => new()
    {
        { ProfileNames.TransportationDepartment, "/institutional-vehicles", """{"identification":"ab\u0000c"}""", "identification" },
        { ProfileNames.TransportationDepartment, "/institutional-drivers", """{"name":"Motorista\u0000 fictício"}""", "name" },
        { ProfileNames.TransportationDepartment, "/reports/vehicle-movements/pdf",
            """{"from":"2026-12-01","to":"2026-12-05","driverName":"ab\u0000c","currentPassword":"Fictitious-Test-Only-123!"}""", "driverName" },
        { ProfileNames.TransportationDepartment, "/event-authorizations", """{"name":"Evento","notes":"ab\u0000c"}""", "notes" },
        { ProfileNames.TransportationDepartment, "/event-authorizations",
            """{"name":"Evento","vehicleRules":[{"vehicleType":"Van","quantity":1},{"vehicleType":"V\u0000an","quantity":1}]}""",
            "vehicleRules[1].vehicleType" },
        { ProfileNames.Doorman, "/institutional-vehicle-usages/departures",
            """{"vehicleId":1,"driverId":1,"departureMileage":10,"itinerary":"ab\u0000c"}""", "itinerary" }
    };

    [Theory]
    [MemberData(nameof(NullCharacterInBody))]
    public async Task NullCharacterInTheBodyIsRefusedByField(string profile, string path, string json, string field)
    {
        using var session = await TestSession.SignInAsync(factory, profile);
        await AssertInvalidAsync(await session.Client.PostAsync(path, Json(json), Ct), field);
        // Another encoding of the same JSON follows the same rule.
        using var unicode = new StringContent(json, Encoding.Unicode, "application/json");
        await AssertInvalidAsync(await session.Client.PostAsync(path, unicode, Ct), field);
        using var marked = new ByteArrayContent([.. Encoding.UTF8.Preamble, .. Encoding.UTF8.GetBytes(json)]);
        marked.Headers.ContentType = new("application/json");
        await AssertInvalidAsync(await session.Client.PostAsync(path, marked, Ct), field);
    }

    [Fact]
    public async Task NullCharacterInTheLoginIsRefused()
    {
        using var client = factory.CreateClient();
        await AssertInvalidAsync(await client.PostAsync("/auth/login",
            Json("""{"email":"a\u0000@example.test","password":"x"}"""), Ct), "email");
    }

    /// <summary>How the name is written, the encoding that the client declares, and the name.</summary>
    public static TheoryData<string, string?, string> UnreadableName => new()
    {
        { "utf-8", null, "Jos\uFFFD" },
        { "utf-8", null, @"Jos\uFFFD" },
        { "utf-8", null, @"Jos\ufffd" },
        { "iso-8859-1", null, "José" },
        { "iso-8859-1", "utf-8", "José" },
        { "iso-8859-1", "us-ascii", "José" },
        { "utf-8", "us-ascii", "José" }
    };

    [Theory]
    [MemberData(nameof(UnreadableName))]
    public async Task UnreadableLetterInTheBodyIsRefusedByField(string written, string? declared, string name)
    {
        using var session = await TestSession.SignInAsync(factory, ProfileNames.TransportationDepartment);
        var tag = Guid.NewGuid().ToString("N");
        var json = $$"""{"name":"{{name}} {{tag}}"}""";

        await AssertInvalidAsync(await session.Client.PostAsync("/institutional-drivers",
            Bytes(Encoding.GetEncoding(written).GetBytes(json), declared), Ct), "name");

        using var scope = factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<ControleAcessoVeiculosDbContext>();
        Assert.False(await db.Pessoas.AnyAsync(person => person.Nome.Contains(tag), Ct));
    }

    [Fact]
    public async Task UnreadableLetterInTheNameOfAFieldIsIgnoredWithTheField()
    {
        using var session = await TestSession.SignInAsync(factory, ProfileNames.TransportationDepartment);
        var json = $$"""{"name":"Motorista ficticio {{Guid.NewGuid():N}}","observação":"texto"}""";
        using var created = await session.Client.PostAsync("/institutional-drivers",
            Bytes(Encoding.Latin1.GetBytes(json), null), Ct);
        Assert.Equal(HttpStatusCode.Created, created.StatusCode);
    }

    [Fact]
    public async Task PasswordWithTheReplacementCharacterStillOpensTheAccount()
    {
        const string password = "Fictitious-\uFFFD-Test-123!";
        using var account = await TestSession.SignInAsync(factory, ProfileNames.Administrator);
        using var changed = await account.Client.PostAsJsonAsync("/auth/password",
            new { currentPassword = TestSession.Password, newPassword = password }, Ct);
        Assert.Equal(HttpStatusCode.NoContent, changed.StatusCode);

        using var client = factory.CreateClient();
        using var login = await client.PostAsJsonAsync("/auth/login", new { email = account.Email, password }, Ct);
        Assert.Equal(HttpStatusCode.OK, login.StatusCode);
        await AssertInvalidAsync(await client.PostAsJsonAsync("/auth/login",
            new { email = "a\uFFFD@example.test", password }, Ct), "email");
    }

    [Fact]
    public async Task HalfOfAUtf16PairIsRefusedByField()
    {
        using var session = await TestSession.SignInAsync(factory, ProfileNames.TransportationDepartment);
        var bytes = Encoding.Unicode.GetBytes("""{"name":"Motorista @ fictício"}""");
        bytes[Array.IndexOf(bytes, (byte)'@') + 1] = 0xD8;
        await AssertInvalidAsync(
            await session.Client.PostAsync("/institutional-drivers", Bytes(bytes, "utf-16"), Ct), "name");
    }

    [Theory]
    [InlineData("utf-8", null)]
    [InlineData("utf-8", "utf-8")]
    [InlineData("iso-8859-1", "iso-8859-1")]
    [InlineData("utf-16", "utf-16")]
    public async Task AccentsAreStoredAsTheyWereTyped(string written, string? declared)
    {
        using var session = await TestSession.SignInAsync(factory, ProfileNames.TransportationDepartment);
        var name = $"José Conceição Fictício {Guid.NewGuid():N}";
        using var created = await session.Client.PostAsync("/institutional-drivers",
            Bytes(Encoding.GetEncoding(written).GetBytes($$"""{"name":"{{name}}"}"""), declared), Ct);
        Assert.Equal(HttpStatusCode.Created, created.StatusCode);

        using var scope = factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<ControleAcessoVeiculosDbContext>();
        Assert.True(await db.Pessoas.AnyAsync(person => person.Nome == name, Ct));
    }

    [Theory]
    [InlineData("windows-1252")]
    [InlineData("utf-7")]
    [InlineData("invented")]
    public async Task UnsupportedEncodingIsRefusedInsteadOfFailing(string charset)
    {
        using var client = factory.CreateClient();
        using var response = await client.PostAsync("/auth/login",
            Bytes(Encoding.UTF8.GetBytes("""{"email":"a@example.test","password":"x"}"""), charset), Ct);
        Assert.Equal(HttpStatusCode.UnsupportedMediaType, response.StatusCode);
        Assert.StartsWith("application/problem+json", response.Content.Headers.ContentType?.ToString());
    }

    [Fact]
    public async Task PermissionIsCheckedBeforeTheContent()
    {
        using var client = factory.CreateClient();
        Assert.Equal(HttpStatusCode.Unauthorized, (await client.GetAsync("/audits?entity=%00", Ct)).StatusCode);
        using var session = await TestSession.SignInAsync(factory, ProfileNames.Doorman);
        Assert.Equal(HttpStatusCode.Forbidden, (await session.Client.GetAsync("/audits?entity=%00", Ct)).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await session.Client.PostAsync("/institutional-vehicles",
            Json("""{"identification":"\u0000"}"""), Ct)).StatusCode);
    }

    [Fact]
    public async Task LongFieldNamesAndManyFieldsKeepTheAnswerShort()
    {
        using var session = await TestSession.SignInAsync(factory, ProfileNames.TransportationDepartment);
        var prefix = new string('a', 100);
        var fields = Enumerable.Range(0, 60).ToDictionary(index => index < 30 ? $"{prefix}{index}" : $"b{index}", _ => "\0");
        using var body = await session.Client.PostAsJsonAsync("/institutional-vehicles", fields, Ct);
        using var query = await session.Client.GetAsync($"/campus-drivers?{prefix}1=%00&{prefix}2=%00", Ct);

        Assert.Equal(HttpStatusCode.BadRequest, body.StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, query.StatusCode);
        using var problem = JsonDocument.Parse(await body.Content.ReadAsStringAsync(Ct));
        Assert.Equal(20, problem.RootElement.GetProperty("errors").EnumerateObject().Count());
    }

    [Fact]
    public async Task IncompleteSurrogateDoesNotHideTheNullCharacter()
    {
        using var session = await TestSession.SignInAsync(factory, ProfileNames.TransportationDepartment);
        await AssertInvalidAsync(await session.Client.PostAsync("/institutional-vehicles",
            Json("""{"unknown":"\ud800","identification":"ab\u0000c"}"""), Ct), "identification");
    }

    [Fact]
    public async Task EscapedBackslashAndMalformedBodiesKeepTheirMeaning()
    {
        using var session = await TestSession.SignInAsync(factory, ProfileNames.TransportationDepartment);
        var identification = $@"QA\\u0000{Guid.NewGuid():N}";
        using var stored = await session.Client.PostAsync("/institutional-vehicles",
            Json($$"""{"identification":"{{identification}}"}"""), Ct);
        Assert.Equal(HttpStatusCode.Created, stored.StatusCode);

        foreach (var malformed in new[] { """{"identification":"\u0000""", """{"identification":"\ud800","color":"\u0000"}""", "" })
        {
            using var refused = await session.Client.PostAsync("/institutional-vehicles", Json(malformed), Ct);
            Assert.Equal(HttpStatusCode.BadRequest, refused.StatusCode);
            Assert.StartsWith("application/problem+json", refused.Content.Headers.ContentType?.ToString());
        }
    }

    [Theory]
    [InlineData("""{"driverId":1,"itinerary":"Percurso fictício","vehicleId":1}""")]
    [InlineData("""{"driverId":1,"itinerary":"Percurso fictício","vehicleId":1,"departureMileage":null}""")]
    public async Task DepartureWithoutMileageIsRefused(string json)
    {
        using var session = await TestSession.SignInAsync(factory, ProfileNames.Doorman);
        await AssertInvalidAsync(await session.Client.PostAsync(
            "/institutional-vehicle-usages/departures", Json(json), Ct), "departureMileage");
    }

    [Fact]
    public async Task ReturnWithoutMileageIsRefusedAndZeroIsAccepted()
    {
        using var session = await TestSession.SignInAsync(factory, ProfileNames.Doorman);
        var (vehicleId, driverId) = await SeedFleetAsync(session.UserId);
        using var departure = await session.Client.PostAsJsonAsync("/institutional-vehicle-usages/departures",
            new { vehicleId, driverId, departureMileage = 0, itinerary = "Percurso fictício" }, Ct);
        Assert.Equal(HttpStatusCode.Created, departure.StatusCode);
        var path = $"/institutional-vehicle-usages/{await ReadIdAsync(departure)}/returns";

        await AssertInvalidAsync(await session.Client.PostAsync(path, Json("{}"), Ct), "returnMileage");
        await AssertInvalidAsync(await session.Client.PostAsync(path, Json("""{"returnMileage":null}"""), Ct), "returnMileage");

        using var returned = await session.Client.PostAsJsonAsync(path, new { returnMileage = 0 }, Ct);
        Assert.Equal(HttpStatusCode.OK, returned.StatusCode);
    }

    [Theory]
    [InlineData("""{"reason":"Conferido com a folha fictícia."}""")]
    [InlineData("""{"reason":"Conferido com a folha fictícia.","accept":null}""")]
    public async Task PaperReviewWithoutADecisionIsRefused(string json)
    {
        using var session = await TestSession.SignInAsync(factory, ProfileNames.TransportationDepartment);
        await AssertInvalidAsync(await session.Client.PostAsync(
            "/paper-reconciliation/imports/1/review", Json(json), Ct), "accept");
    }

    [Theory]
    [InlineData(0)]
    [InlineData(-1)]
    public async Task AccessIdThatCannotExistIsNotFound(int id)
    {
        using var session = await TestSession.SignInAsync(factory, ProfileNames.Doorman);
        using var exit = await session.Client.PostAsync($"/access-records/{id}/exit", null, Ct);
        using var closure = await session.Client.PostAsJsonAsync($"/access-records/{id}/exceptional-closure",
            new { reason = "RegistroDeSaidaOmitido", observation = "Saída fictícia sem horário observado." }, Ct);
        using var correction = await session.Client.PutAsJsonAsync($"/access-records/{id}/correction",
            new
            {
                objective = "Objetivo fictício",
                categoryName = AccessCategoryNames.Visitor,
                justification = "Correção fictícia do registro."
            }, Ct);

        Assert.All([exit, closure, correction], response => Assert.Equal(HttpStatusCode.NotFound, response.StatusCode));
    }

    [Theory]
    [InlineData(ProfileNames.Doorman, "/access-records/history")]
    [InlineData(ProfileNames.TransportationDepartment, "/institutional-vehicle-usages/history")]
    public async Task EndDateAtTheStartOfTheCalendarIsRefused(string profile, string path)
    {
        using var session = await TestSession.SignInAsync(factory, profile);
        await AssertInvalidAsync(await session.Client.GetAsync($"{path}?to=0001-01-01T00:00:00Z", Ct), "period");
        await AssertInvalidAsync(await session.Client.GetAsync($"{path}?to=0001-01-30T23:59:59Z", Ct), "period");
        Assert.Equal(HttpStatusCode.OK,
            (await session.Client.GetAsync($"{path}?from=0001-01-01T00:00:00Z&to=0001-01-02T00:00:00Z", Ct)).StatusCode);
    }

    [Fact]
    public async Task EventWithANullVehicleRuleIsRefused()
    {
        using var session = await TestSession.SignInAsync(factory, ProfileNames.TransportationDepartment);
        const string body = """
            {"name":"Evento fictício","responsible":"Responsável fictício","responsibleEmail":"evento@example.test",
             "startsAtUtc":"2030-01-01T12:00:00Z","endsAtUtc":"2030-01-01T18:00:00Z","area":"Área fictícia",
             "overnightAllowed":false,"parkingLocation":"Interno","vehicleRules":[{"vehicleType":"Van","quantity":1},null]}
            """;
        await AssertInvalidAsync(await session.Client.PostAsync("/event-authorizations", Json(body), Ct), "vehicleRules[1]");
        await AssertInvalidAsync(await session.Client.PutAsync("/event-authorizations/1", Json(body), Ct), "vehicleRules[1]");
    }

    private static StringContent Json(string content) => new(content, Encoding.UTF8, "application/json");

    private static ByteArrayContent Bytes(byte[] content, string? charset)
    {
        var body = new ByteArrayContent(content);
        body.Headers.ContentType = new("application/json") { CharSet = charset };
        return body;
    }

    private static async Task AssertInvalidAsync(HttpResponseMessage response, string field)
    {
        using var _ = response;
        var body = await response.Content.ReadAsStringAsync(Ct);
        Assert.True(response.StatusCode == HttpStatusCode.BadRequest, $"{response.StatusCode}: {body}");
        Assert.StartsWith("application/problem+json", response.Content.Headers.ContentType?.ToString());
        using var problem = JsonDocument.Parse(body);
        Assert.Equal(field, Assert.Single(problem.RootElement.GetProperty("errors").EnumerateObject()).Name);
        Assert.False(string.IsNullOrEmpty(problem.RootElement.GetProperty("correlationId").GetString()));
    }

    private static async Task<int> ReadIdAsync(HttpResponseMessage response)
    {
        using var body = JsonDocument.Parse(await response.Content.ReadAsStringAsync(Ct));
        return body.RootElement.GetProperty("id").GetInt32();
    }

    private async Task<(int VehicleId, int DriverId)> SeedFleetAsync(int actorId)
    {
        using var scope = factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<ControleAcessoVeiculosDbContext>();
        var vehicle = new Veiculo(TestPlate.From(Guid.NewGuid().ToString("N")), "Automóvel", null, true);
        var driver = new Pessoa($"Motorista fictício {Guid.NewGuid():N}");
        db.AddRange(vehicle, driver);
        await db.SaveChangesAsync(Ct);
        db.Add(new MotoristaInstitucional(driver.Id, actorId, DateTime.UtcNow));
        await db.SaveChangesAsync(Ct);
        return (vehicle.Id, driver.Id);
    }
}
