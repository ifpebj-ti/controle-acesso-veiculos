using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using System.Text.Json.Nodes;
using ControleAcessoVeiculos.Application.Authorization;
using ControleAcessoVeiculos.Infrastructure.Data;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;

namespace ControleAcessoVeiculos.IntegrationTests;

/// <summary>
/// The three creations that a repetition would store twice accept an optional request key. Every
/// request here confirms the possible duplicate, which is when nothing else stops the repetition.
/// </summary>
[Collection(IntegrationTestCollection.Name)]
public sealed class RequestKeyTests(ApiFactory factory)
{
    private const string Events = "/event-authorizations";
    private const string Drivers = "/institutional-drivers";
    private const string CampusDrivers = "/campus-drivers";

    private static CancellationToken Ct => TestContext.Current.CancellationToken;

    public static TheoryData<string, string, int> Creations => new()
    {
        { Events, "event_authorization_request_key_reused", 1 },
        { Drivers, "institutional_driver_request_key_reused", 2 },
        { CampusDrivers, "campus_driver_request_key_reused", 1 }
    };

    [Theory]
    [MemberData(nameof(Creations))]
    public async Task RepeatedKeyReturnsTheFirstResultWithoutStoringAgain(string path, string _, int audits)
    {
        using var transport = await SignInAsync();
        var request = Request(path, Guid.NewGuid());

        var first = await PostAsync(transport, path, request);
        // The content is compared after it is normalized, as it is stored.
        var repeated = Copy(request, "name", $"  {request["name"]} ");
        var second = await PostAsync(transport, path, repeated);

        Assert.Equal(HttpStatusCode.Created, first.StatusCode);
        Assert.Equal(HttpStatusCode.OK, second.StatusCode);
        AssertSameRecord(await ReadAsync(first), await ReadAsync(second));
        Assert.Equal(1, await CountAsync(path, request));
        Assert.Equal(audits, await CountAuditsAsync(transport));
    }

    [Theory]
    [MemberData(nameof(Creations))]
    public async Task SimultaneousRequestsWithTheSameKeyAreStoredOnce(string path, string _, int audits)
    {
        for (var attempt = 0; attempt < 8; attempt++)
        {
            using var transport = await SignInAsync();
            var request = Request(path, Guid.NewGuid());

            var responses = await Task.WhenAll(Enumerable.Range(0, 3).Select(_ => PostAsync(transport, path, request)));

            Assert.Equal([HttpStatusCode.OK, HttpStatusCode.OK, HttpStatusCode.Created],
                responses.Select(response => response.StatusCode).Order());
            var records = await Task.WhenAll(responses.Select(ReadAsync));
            Assert.All(records, record => AssertSameRecord(records[0], record));
            Assert.Equal(1, await CountAsync(path, request));
            Assert.Equal(audits, await CountAuditsAsync(transport));
        }
    }

    [Theory]
    [MemberData(nameof(Creations))]
    public async Task KeyWithOtherContentIsRefused(string path, string code, int audits)
    {
        using var transport = await SignInAsync();
        var request = Request(path, Guid.NewGuid());
        var other = Copy(request, "name", NewName());
        (await PostAsync(transport, path, request)).EnsureSuccessStatusCode();

        await AssertRefusedAsync(await PostAsync(transport, path, other), code, "requestKey");

        Assert.Equal(0, await CountAsync(path, other));
        Assert.Equal(audits, await CountAuditsAsync(transport));

        var (left, right) = (Request(path, Guid.NewGuid()), NewName());
        var responses = await Task.WhenAll(
            PostAsync(transport, path, left), PostAsync(transport, path, Copy(left, "name", right)));
        Assert.Single(responses, response => response.StatusCode == HttpStatusCode.Created);
        await AssertRefusedAsync(
            Assert.Single(responses, response => response.StatusCode == HttpStatusCode.Conflict), code, "requestKey");
        Assert.Equal(1, await CountAsync(path, left) + await CountAsync(path, Copy(left, "name", right)));
    }

    [Theory]
    [MemberData(nameof(Creations))]
    public async Task KeyOfAnotherPersonIsNeitherReturnedNorRevealed(string path, string _, int audits)
    {
        using var owner = await SignInAsync();
        using var other = await SignInAsync();
        var request = Request(path, Guid.NewGuid());
        var stored = await ReadAsync(await PostAsync(owner, path, request));

        var different = Copy(request, "name", NewName());
        var response = await PostAsync(other, path, different);

        // The same answer that a key nobody used would get.
        Assert.Equal(HttpStatusCode.Created, response.StatusCode);
        var body = await ReadAsync(response);
        Assert.NotEqual(IdOf(stored), IdOf(body));
        Assert.Equal(different["name"]!.GetValue<string>(), body.GetProperty("name").GetString());
        Assert.Equal(audits, await CountAuditsAsync(other));
        Assert.Equal(HttpStatusCode.OK, (await PostAsync(owner, path, request)).StatusCode);
    }

    [Theory]
    [InlineData(Events)]
    [InlineData(Drivers)]
    [InlineData(CampusDrivers)]
    public async Task InvalidKeyIsRefusedAndNullIsTheSameAsNoKey(string path)
    {
        using var transport = await SignInAsync();
        var request = Request(path, Guid.Empty);

        var empty = await PostAsync(transport, path, request);
        Assert.Equal(HttpStatusCode.BadRequest, empty.StatusCode);
        Assert.True((await ReadAsync(empty)).GetProperty("errors").TryGetProperty("requestKey", out _));
        Assert.Equal(HttpStatusCode.BadRequest,
            (await PostAsync(transport, path, Copy(request, "requestKey", "not-a-key"))).StatusCode);
        Assert.Equal(0, await CountAsync(path, request));

        var withoutKey = Copy(request, "requestKey", null);
        Assert.Equal(HttpStatusCode.Created, (await PostAsync(transport, path, withoutKey)).StatusCode);
        Assert.Equal(HttpStatusCode.Created, (await PostAsync(transport, path, withoutKey)).StatusCode);
        Assert.Equal(2, await CountAsync(path, request));
    }

    [Theory]
    [InlineData(Drivers)]
    [InlineData(CampusDrivers)]
    public async Task RepetitionIsNotMistakenForAnotherPersonWithTheSameName(string path)
    {
        using var transport = await SignInAsync();
        var request = Copy(Request(path, Guid.NewGuid()), "confirmPossibleDuplicate", false);

        Assert.Equal(HttpStatusCode.Created, (await PostAsync(transport, path, request)).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await PostAsync(transport, path, request)).StatusCode);
        // Another key is another intention, and the warning still applies to it.
        Assert.Equal(HttpStatusCode.Conflict,
            (await PostAsync(transport, path, Copy(request, "requestKey", Guid.NewGuid()))).StatusCode);
        Assert.Equal(1, await CountAsync(path, request));
    }

    [Fact]
    public async Task KeyOfAnEditedOrCancelledEventReturnsItAsItIsNow()
    {
        using var owner = await SignInAsync();
        using var editor = await SignInAsync();
        var request = Request(Events, Guid.NewGuid());
        var id = IdOf(await ReadAsync(await PostAsync(owner, Events, request)));
        var edited = Copy(request, "area", "Área fictícia nova");
        (await editor.Client.PutAsJsonAsync($"{Events}/{id}", edited, Ct)).EnsureSuccessStatusCode();

        var afterEdit = await PostAsync(owner, Events, request);
        Assert.Equal(HttpStatusCode.OK, afterEdit.StatusCode);
        var current = await ReadAsync(afterEdit);
        Assert.Equal(id, IdOf(current));
        Assert.Equal("Área fictícia nova", current.GetProperty("area").GetString());
        // The key belongs to the original content, not to the edited one.
        await AssertRefusedAsync(
            await PostAsync(owner, Events, edited), "event_authorization_request_key_reused", "requestKey");

        (await editor.Client.DeleteAsync($"{Events}/{id}", Ct)).EnsureSuccessStatusCode();
        var afterCancel = await PostAsync(owner, Events, request);
        Assert.Equal(HttpStatusCode.OK, afterCancel.StatusCode);
        Assert.False((await ReadAsync(afterCancel)).GetProperty("active").GetBoolean());
        Assert.Equal(1, await CountAsync(Events, request));
    }

    [Fact]
    public async Task KeyOfADeactivatedDriverDoesNotAuthorizeAgain()
    {
        using var transport = await SignInAsync();
        var request = Request(Drivers, Guid.NewGuid());
        var id = IdOf(await ReadAsync(await PostAsync(transport, Drivers, request)));
        (await transport.Client.DeleteAsync($"{Drivers}/{id}", Ct)).EnsureSuccessStatusCode();

        await AssertRefusedAsync(
            await PostAsync(transport, Drivers, request), "institutional_driver_already_inactive", "driver");

        Assert.Equal(1, await CountAsync(Drivers, request));
    }

    /// <summary>A known document reactivates the driver, so a late repetition could undo a later decision.</summary>
    [Theory]
    [InlineData(true)]
    [InlineData(false)]
    public async Task KeyThatReactivatedADriverNeverUndoesALaterDeactivation(bool repeatedWhileActive)
    {
        using var author = await SignInAsync();
        using var other = await SignInAsync();
        var (id, request) = await SeedInactiveDriverAsync(other);

        var first = await PostAsync(author, Drivers, request);
        Assert.Equal(HttpStatusCode.Created, first.StatusCode);
        var stored = await ReadAsync(first);
        Assert.Equal(id, IdOf(stored));

        if (repeatedWhileActive)
        {
            var repeated = await PostAsync(author, Drivers, request);
            Assert.Equal(HttpStatusCode.OK, repeated.StatusCode);
            AssertSameRecord(stored, await ReadAsync(repeated));
        }

        (await other.Client.DeleteAsync($"{Drivers}/{id}", Ct)).EnsureSuccessStatusCode();
        await AssertRefusedAsync(
            await PostAsync(author, Drivers, request), "institutional_driver_already_inactive", "driver");
        await AssertRefusedAsync(await PostAsync(author, Drivers, Copy(request, "confirmPossibleDuplicate", false)),
            "institutional_driver_request_key_reused", "requestKey");

        Assert.False(await IsActiveDriverAsync(id));
        Assert.Equal(1, await CountAuditsAsync(author));
    }

    [Fact]
    public async Task SimultaneousRequestsWithTheSameKeyReactivateADriverOnce()
    {
        for (var attempt = 0; attempt < 8; attempt++)
        {
            using var author = await SignInAsync();
            using var other = await SignInAsync();
            var (id, request) = await SeedInactiveDriverAsync(other);

            var responses = await Task.WhenAll(PostAsync(author, Drivers, request), PostAsync(author, Drivers, request));

            Assert.Equal([HttpStatusCode.OK, HttpStatusCode.Created],
                responses.Select(response => response.StatusCode).Order());
            Assert.True(await IsActiveDriverAsync(id));
            Assert.Equal(1, await CountAuditsAsync(author));
        }
    }

    [Fact]
    public async Task KeyOfAChangedPreRegistrationReturnsTheFirstVehicleAndTheCurrentState()
    {
        using var transport = await SignInAsync();
        var request = Request(CampusDrivers, Guid.NewGuid());
        var stored = await ReadAsync(await PostAsync(transport, CampusDrivers, request));
        var personId = stored.GetProperty("personId").GetInt32();
        (await transport.Client.PostAsJsonAsync($"{CampusDrivers}/{personId}/vehicles",
            new { plate = NewPlate(), vehicleType = "Van" }, Ct)).EnsureSuccessStatusCode();

        AssertSameRecord(stored, await ReadAsync(await PostAsync(transport, CampusDrivers, request)));

        (await transport.Client.PostAsync($"{CampusDrivers}/{personId}/deactivate", null, Ct)).EnsureSuccessStatusCode();
        var repeated = await PostAsync(transport, CampusDrivers, request);
        Assert.Equal(HttpStatusCode.OK, repeated.StatusCode);
        Assert.False((await ReadAsync(repeated)).GetProperty("active").GetBoolean());
        Assert.Equal(1, await CountAsync(CampusDrivers, request));
    }

    private static async Task<(int Id, JsonObject Request)> SeedInactiveDriverAsync(TestSession session)
    {
        var request = Request(Drivers, Guid.NewGuid());
        request["documentType"] = "TESTE";
        request["documentNumber"] = Guid.NewGuid().ToString("N")[..20];
        var id = IdOf(await ReadAsync(await PostAsync(session, Drivers, request)));
        (await session.Client.DeleteAsync($"{Drivers}/{id}", Ct)).EnsureSuccessStatusCode();
        return (id, Copy(request, "requestKey", Guid.NewGuid()));
    }

    private async Task<bool> IsActiveDriverAsync(int id)
    {
        using var scope = factory.Services.CreateScope();
        return await scope.ServiceProvider.GetRequiredService<ControleAcessoVeiculosDbContext>()
            .MotoristasInstitucionais.Where(driver => driver.Id == id).Select(driver => driver.Ativo).SingleAsync(Ct);
    }

    private Task<TestSession> SignInAsync() =>
        TestSession.SignInAsync(factory, ProfileNames.TransportationDepartment);

    private static Task<HttpResponseMessage> PostAsync(TestSession session, string path, JsonObject request) =>
        session.Client.PostAsJsonAsync(path, request, Ct);

    private static async Task<JsonElement> ReadAsync(HttpResponseMessage response) =>
        await response.Content.ReadFromJsonAsync<JsonElement>(Ct);

    private static int IdOf(JsonElement record) =>
        (record.TryGetProperty("id", out var id) ? id : record.GetProperty("personId")).GetInt32();

    // A stored instant has microseconds, while the first response still has the ticks of the clock.
    private static void AssertSameRecord(JsonElement expected, JsonElement actual)
    {
        Assert.Equal(IdOf(expected), IdOf(actual));
        foreach (var property in expected.EnumerateObject().Where(item => !item.Name.EndsWith("AtUtc", StringComparison.Ordinal)))
        {
            Assert.Equal(property.Value.GetRawText(), actual.GetProperty(property.Name).GetRawText());
        }
    }

    private static async Task AssertRefusedAsync(HttpResponseMessage response, string code, string field)
    {
        Assert.Equal(HttpStatusCode.Conflict, response.StatusCode);
        var body = await ReadAsync(response);
        Assert.Equal(code, body.GetProperty("code").GetString());
        Assert.NotEmpty(body.GetProperty("errors").GetProperty(field).EnumerateArray());
    }

    private async Task<int> CountAsync(string path, JsonObject request)
    {
        var name = request["name"]!.GetValue<string>();
        using var scope = factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<ControleAcessoVeiculosDbContext>();
        return path == Events
            ? await db.EventosAcesso.CountAsync(x => x.Nome == name, Ct)
            : await db.Pessoas.CountAsync(x => x.Nome == name, Ct);
    }

    private async Task<int> CountAuditsAsync(TestSession session)
    {
        using var scope = factory.Services.CreateScope();
        return await scope.ServiceProvider.GetRequiredService<ControleAcessoVeiculosDbContext>().Auditorias.CountAsync(
            x => x.UsuarioId == session.UserId &&
                (x.Entidade == "EventoAcesso" || x.Entidade == "Pessoa" || x.Entidade == "MotoristaInstitucional"), Ct);
    }

    private static JsonObject Request(string path, Guid requestKey)
    {
        var request = path switch
        {
            Events => JsonSerializer.SerializeToNode(new
            {
                responsible = "Responsável fictício",
                responsibleEmail = "organizacao.ficticia@example.test",
                startsAtUtc = DateTimeOffset.UtcNow.AddDays(1),
                endsAtUtc = DateTimeOffset.UtcNow.AddDays(2),
                area = "Área fictícia",
                overnightAllowed = false,
                parkingLocation = "Interno",
                vehicleRules = new[] { new { vehicleType = "Van", quantity = 2 } }
            }),
            Drivers => JsonSerializer.SerializeToNode(new { confirmPossibleDuplicate = true }),
            _ => JsonSerializer.SerializeToNode(new
            {
                affiliation = "Federal",
                birthDate = "1990-01-01",
                birthDateConfirmed = true,
                plate = NewPlate(),
                vehicleType = "Automóvel",
                confirmPossibleDuplicate = true
            })
        };
        var result = request!.AsObject();
        result["name"] = NewName();
        result["requestKey"] = requestKey;
        return result;
    }

    private static JsonObject Copy(JsonObject request, string property, JsonNode? value)
    {
        var copy = request.DeepClone().AsObject();
        copy[property] = value;
        return copy;
    }

    private static string NewName() => $"Registro Fictício {Guid.NewGuid():N}";

    private static string NewPlate() => TestPlate.From(Guid.NewGuid().ToString("N"));
}
