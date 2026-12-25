using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json;
using ControleAcessoVeiculos.Application.AccessRecords;
using ControleAcessoVeiculos.Application.Authentication;
using ControleAcessoVeiculos.Application.Authorization;
using ControleAcessoVeiculos.Application.EventAuthorizations;
using ControleAcessoVeiculos.Domain.Entities;
using ControleAcessoVeiculos.Infrastructure.Data;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;

namespace ControleAcessoVeiculos.IntegrationTests;

[Collection(IntegrationTestCollection.Name)]
public sealed class EventEditingTests(ApiFactory factory)
{
    private const string Password = "Test-only-password-123!";
    private const string Email = "organizacao.ficticia@example.test";
    private const string Phone = "+5581999990000";

    private static CancellationToken Ct => TestContext.Current.CancellationToken;

    [Fact]
    public async Task RulesWithoutEntriesCanBeAddedChangedReplacedAndRemoved()
    {
        using var client = await LoginAsync(ProfileNames.Administrator);
        var usedPlate = NewPlate();
        var wrongPlate = NewPlate();
        var rightPlate = NewPlate();
        var created = await CreateAsync(client, Rule("Van", 1, usedPlate), Rule("Carro", 1, wrongPlate), Rule("Ônibus", 4));
        await EnterAsync(client, created.Id, usedPlate, "Van");
        var used = Find(created, usedPlate);

        var updated = await UpdateAsync(client, created,
            Rule("Van", 1, usedPlate), Rule("Carro", 1, rightPlate), Rule("Moto", 2));

        Assert.Equal(3, updated.VehicleRules.Count);
        Assert.Equal(used.Id, Find(updated, usedPlate).Id);
        Assert.Equal(1, Find(updated, usedPlate).PresentQuantity);
        Assert.Contains(updated.VehicleRules, rule => rule.Plate == rightPlate);
        Assert.Contains(updated.VehicleRules, rule => rule is { VehicleType: "MOTO", Quantity: 2, Plate: null });

        // The type of a plate that never entered can be corrected without replacing the rule.
        var retyped = await UpdateAsync(client, updated,
            Rule("Van", 1, usedPlate), Rule("Caminhonete", 1, rightPlate), Rule("Moto", 2));
        Assert.Equal(Find(updated, rightPlate).Id, Find(retyped, rightPlate).Id);
        Assert.Equal("CAMINHONETE", Find(retyped, rightPlate).VehicleType);
    }

    [Fact]
    public async Task RuleWithEntryCannotBeRemovedReplatedOrRetypedEvenAfterExit()
    {
        using var client = await LoginAsync(ProfileNames.Administrator);
        var plate = NewPlate();
        var otherPlate = NewPlate();
        var created = await CreateAsync(client, Rule("Van", 1, plate), Rule("Carro", 1, otherPlate));
        var access = await EnterAsync(client, created.Id, plate, "Van");
        await ExitAsync(client, access.Id);
        var removedKey = $"removedVehicleRules[{Find(created, plate).Id}]";

        await AssertRefusedAsync(client, created, removedKey, "removido", plate, Rule("Carro", 1, otherPlate));
        await AssertRefusedAsync(client, created, removedKey, "placa", plate,
            Rule("Van", 1, NewPlate()), Rule("Carro", 1, otherPlate));
        await AssertRefusedAsync(client, created, "vehicleRules[1]", "tipo", plate,
            Rule("Carro", 1, otherPlate), Rule("Carro", 1, plate));
        // Exchanging the types of two plates is refused only for the plate that already entered.
        await AssertRefusedAsync(client, created, "vehicleRules[0]", "tipo", plate,
            Rule("Carro", 1, plate), Rule("Van", 1, otherPlate));

        var current = await FindAsync(client, created.Name);
        Assert.Equal(created.VehicleRules.Select(rule => rule.Id).Order(), current.VehicleRules.Select(rule => rule.Id).Order());
        Assert.Null(current.UpdatedAtUtc);

        // Sending the same rules in another order changes nothing.
        var reordered = await UpdateAsync(client, created, Rule("Carro", 1, otherPlate), Rule("Van", 1, plate));
        Assert.Null(reordered.UpdatedAtUtc);
    }

    [Fact]
    public async Task QuantityCanRiseOrFallOnlyToTheVehiclesPresent()
    {
        using var client = await LoginAsync(ProfileNames.Administrator);
        var created = await CreateAsync(client, Rule("Van", 3));
        var first = await EnterAsync(client, created.Id, NewPlate(), "Van");
        await EnterAsync(client, created.Id, NewPlate(), "Van");
        var ruleId = Assert.Single(created.VehicleRules).Id;

        await AssertRefusedAsync(client, created, "vehicleRules[0]", "(2)", first.Plate, Rule("Van", 1));
        var lowered = Assert.Single((await UpdateAsync(client, created, Rule("Van", 2))).VehicleRules);
        Assert.Equal((ruleId, 2, 0), (lowered.Id, lowered.Quantity, lowered.RemainingQuantity));
        Assert.Equal(HttpStatusCode.Conflict, (await TryEnterAsync(client, created.Id, NewPlate(), "Van")).StatusCode);

        var raised = Assert.Single((await UpdateAsync(client, created, Rule("Van", 5))).VehicleRules);
        Assert.Equal((ruleId, 5, 3), (raised.Id, raised.Quantity, raised.RemainingQuantity));

        await ExitAsync(client, first.Id);
        var last = Assert.Single((await UpdateAsync(client, created, Rule("Van", 1))).VehicleRules);
        Assert.Equal((ruleId, 1, 2), (last.Id, last.PresentQuantity, last.TotalEntries));
    }

    [Fact]
    public async Task PeriodCannotLeaveRegisteredEntriesOutside()
    {
        using var client = await LoginAsync(ProfileNames.Administrator);
        var plate = NewPlate();
        var created = await CreateAsync(client, Rule("Van", 1, plate));
        var access = await EnterAsync(client, created.Id, plate, "Van");
        await ExitAsync(client, access.Id);

        foreach (var (start, end) in new[]
        {
            (DateTime.UtcNow.AddHours(1), created.EndsAtUtc),
            (created.StartsAtUtc, created.StartsAtUtc.AddMinutes(1))
        })
        {
            var refused = await PutAsync(client, created.Id,
                Payload(created.Name, start, end, new { responsibleEmail = Email }, Rule("Van", 1, plate)));
            Assert.Equal(HttpStatusCode.Conflict, refused.StatusCode);
            using var body = JsonDocument.Parse(await refused.Content.ReadAsStringAsync(Ct));
            Assert.Contains("período", body.RootElement.GetProperty("errors").GetProperty("period")[0].GetString());
        }

        var extended = await PutAsync(client, created.Id, Payload(created.Name, created.StartsAtUtc.AddHours(-1),
            created.EndsAtUtc.AddDays(1), new { responsibleEmail = Email }, Rule("Van", 1, plate)));
        Assert.Equal(HttpStatusCode.OK, extended.StatusCode);
    }

    [Fact]
    public async Task CancelledEventExplainsWhyItCannotBeEdited()
    {
        using var client = await LoginAsync(ProfileNames.Administrator);
        var created = await CreateAsync(client, Rule("Van", 1));
        (await client.DeleteAsync($"/event-authorizations/{created.Id}", Ct)).EnsureSuccessStatusCode();

        await AssertRefusedAsync(client, created, "event", "cancelado", Email, Rule("Van", 2));
    }

    [Fact]
    public async Task ConcurrentReductionAndEntryNeverExceedTheQuantity()
    {
        using var client = await LoginAsync(ProfileNames.Administrator);
        for (var attempt = 0; attempt < 5; attempt++)
        {
            var created = await CreateAsync(client, Rule("Van", 2));
            await EnterAsync(client, created.Id, NewPlate(), "Van");

            var entry = TryEnterAsync(client, created.Id, NewPlate(), "Van");
            var edit = PutAsync(client, created.Id, Payload(created, Rule("Van", 1)));
            await Task.WhenAll(entry, edit);

            var rule = Assert.Single((await FindAsync(client, created.Name)).VehicleRules);
            var entered = (await entry).StatusCode == HttpStatusCode.Created;
            Assert.Equal(entered ? HttpStatusCode.Conflict : HttpStatusCode.OK, (await edit).StatusCode);
            Assert.Equal(entered ? (2, 2) : (1, 1), (rule.Quantity, rule.PresentQuantity));
        }
    }

    [Fact]
    public async Task ConcurrentRemovalAndFirstEntryKeepTheEntryLinked()
    {
        using var client = await LoginAsync(ProfileNames.Administrator);
        for (var attempt = 0; attempt < 5; attempt++)
        {
            var plate = NewPlate();
            var created = await CreateAsync(client, Rule("Van", 1, plate), Rule("Ônibus", 1));

            var entry = TryEnterAsync(client, created.Id, plate, "Van");
            var edit = PutAsync(client, created.Id, Payload(created, Rule("Ônibus", 1)));
            await Task.WhenAll(entry, edit);

            var entered = (await entry).StatusCode == HttpStatusCode.Created;
            Assert.Equal(entered ? HttpStatusCode.Conflict : HttpStatusCode.OK, (await edit).StatusCode);
            Assert.Equal(entered, (await FindAsync(client, created.Name)).VehicleRules.Any(rule => rule.Plate == plate));
        }
    }

    [Fact]
    public async Task SeparateContactsAreStoredReturnedAndKeptOutOfAuditAndLogs()
    {
        using var client = await LoginAsync(ProfileNames.Administrator);
        var name = $"Evento {Guid.NewGuid():N}";
        var start = DateTime.UtcNow.AddMinutes(-5);
        var response = await client.PostAsJsonAsync("/event-authorizations",
            Payload(name, start, start.AddDays(1), new { responsibleEmail = Email, responsiblePhone = "(81) 99999-0000" }, Rule("Van", 1)), Ct);
        Assert.Equal(HttpStatusCode.Created, response.StatusCode);
        var created = (await response.Content.ReadFromJsonAsync<EventAuthorizationRecord>(Ct))!;
        AssertContact(created, Email, Email, Phone);

        using var doorman = await LoginAsync(ProfileNames.Doorman);
        // Read back the timestamps as PostgreSQL stores them, so an echo is not a change.
        created = await FindAsync(doorman, name);
        AssertContact(created, Email, Email, Phone);

        // The current client only echoes responsibleContact, so the phone must survive.
        AssertContact(await PutOkAsync(client, created, new { responsibleContact = Email }), Email, Email, Phone);
        AssertContact(await PutOkAsync(client, created, new { responsiblePhone = "81 3726-1234" }), "+558137261234", null, "+558137261234");
        AssertContact(await PutOkAsync(client, created, new { responsibleContact = "outro@example.test" }), "outro@example.test", "outro@example.test", null);

        var invalid = await PutAsync(client, created.Id,
            Payload(name, created.StartsAtUtc, created.EndsAtUtc, new { responsibleContact = "3726-1234" }, Rule("Van", 1)));
        Assert.Equal(HttpStatusCode.BadRequest, invalid.StatusCode);
        Assert.Contains("responsibleContact", await invalid.Content.ReadAsStringAsync(Ct));

        using var scope = factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<ControleAcessoVeiculosDbContext>();
        var audits = await db.Auditorias.AsNoTracking()
            .Where(item => item.Entidade == nameof(EventoAcesso) && item.RegistroId == created.Id)
            .OrderBy(item => item.Id).ToListAsync(Ct);
        Assert.Equal(3, audits.Count);
        using (var data = JsonDocument.Parse(audits[1].DadosNovos!))
        {
            Assert.True(data.RootElement.GetProperty("responsibleContactChanged").GetBoolean());
            Assert.False(data.RootElement.GetProperty("hadResponsibleEmail").GetBoolean());
            Assert.True(data.RootElement.GetProperty("hadResponsiblePhone").GetBoolean());
        }

        var recorded = string.Join('\n', audits.Select(item => $"{item.DadosAnteriores}{item.DadosNovos}{item.Detalhes}")) +
            string.Join('\n', factory.RequestLogs.Messages);
        foreach (var value in new[] { Email, "outro@example.test", "99999-0000", "81999990000", "3726-1234", "8137261234" })
        {
            Assert.DoesNotContain(value, recorded, StringComparison.OrdinalIgnoreCase);
        }
    }

    [Fact]
    public async Task OlderContactWithoutChannelIsKeptUntilReplaced()
    {
        using var client = await LoginAsync(ProfileNames.Administrator);
        var created = await CreateAsync(client, Rule("Van", 1));
        using (var scope = factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<ControleAcessoVeiculosDbContext>();
            await db.Database.ExecuteSqlAsync(
                $"UPDATE dbo.eventos_acesso SET contato_responsavel = '3726-1234', email_responsavel = NULL WHERE id = {created.Id}", Ct);
        }

        var kept = await PutAsync(client, created.Id, Payload(created.Name, created.StartsAtUtc, created.EndsAtUtc,
            new { responsibleContact = "3726-1234" }, Rule("Van", 2)));
        Assert.Equal(HttpStatusCode.OK, kept.StatusCode);
        AssertContact((await kept.Content.ReadFromJsonAsync<EventAuthorizationRecord>(Ct))!, "3726-1234", null, null);
        AssertContact(await PutOkAsync(client, created, new { responsiblePhone = Phone }), Phone, null, Phone);
    }

    [Theory]
    [InlineData(ProfileNames.Doorman)]
    [InlineData(ProfileNames.SecurityGuard)]
    public async Task OperationalProfilesCannotEditRunningEvent(string profile)
    {
        using var manager = await LoginAsync(ProfileNames.TransportationDepartment);
        var created = await CreateAsync(manager, Rule("Van", 1));
        using var client = await LoginAsync(profile);

        Assert.Equal(HttpStatusCode.Forbidden,
            (await PutAsync(client, created.Id, Payload(created, Rule("Van", 2)))).StatusCode);
        Assert.Null((await FindAsync(client, created.Name)).UpdatedAtUtc);
    }

    private static async Task AssertRefusedAsync(
        HttpClient client,
        EventAuthorizationRecord source,
        string key,
        string expectedText,
        string hiddenValue,
        params object[] rules)
    {
        var response = await PutAsync(client, source.Id, Payload(source, rules));
        Assert.Equal(HttpStatusCode.Conflict, response.StatusCode);
        var text = await response.Content.ReadAsStringAsync(Ct);
        Assert.DoesNotContain(hiddenValue, text, StringComparison.OrdinalIgnoreCase);
        using var body = JsonDocument.Parse(text);
        var error = Assert.Single(body.RootElement.GetProperty("errors").EnumerateObject());
        Assert.Equal(key, error.Name);
        Assert.Contains(expectedText, error.Value[0].GetString());
        Assert.Contains(expectedText, body.RootElement.GetProperty("message").GetString());
    }

    private static void AssertContact(EventAuthorizationRecord item, string? contact, string? email, string? phone) =>
        Assert.Equal((contact, email, phone), (item.ResponsibleContact, item.ResponsibleEmail, item.ResponsiblePhone));

    private static EventVehicleRuleRecord Find(EventAuthorizationRecord item, string plate) =>
        Assert.Single(item.VehicleRules, rule => rule.Plate == plate);

    private static string NewPlate() => TestPlate.From(Guid.NewGuid().ToString("N"));

    private static object Rule(string vehicleType, int quantity, string? plate = null) =>
        new { vehicleType, quantity, plate };

    private static Dictionary<string, object> Payload(EventAuthorizationRecord source, params object[] rules) =>
        Payload(source.Name, source.StartsAtUtc, source.EndsAtUtc, new { responsibleEmail = Email }, rules);

    private static Dictionary<string, object> Payload(
        string name, DateTime start, DateTime end, object contact, params object[] rules)
    {
        var payload = new Dictionary<string, object>
        {
            ["name"] = name,
            ["responsible"] = "Responsável fictício",
            ["startsAtUtc"] = start,
            ["endsAtUtc"] = end,
            ["area"] = "Área fictícia",
            ["overnightAllowed"] = false,
            ["parkingLocation"] = "Interno",
            ["vehicleRules"] = rules
        };
        foreach (var property in contact.GetType().GetProperties())
        {
            payload[property.Name] = property.GetValue(contact)!;
        }

        return payload;
    }

    private static async Task<EventAuthorizationRecord> CreateAsync(HttpClient client, params object[] rules)
    {
        var start = DateTime.UtcNow.AddMinutes(-5);
        var response = await client.PostAsJsonAsync("/event-authorizations",
            Payload($"Evento {Guid.NewGuid():N}", start, start.AddDays(1), new { responsibleEmail = Email }, rules), Ct);
        Assert.Equal(HttpStatusCode.Created, response.StatusCode);
        var created = (await response.Content.ReadFromJsonAsync<EventAuthorizationRecord>(Ct))!;
        // Read back the timestamps as PostgreSQL stores them, in microseconds.
        return await FindAsync(client, created.Name);
    }

    private static Task<HttpResponseMessage> PutAsync(HttpClient client, int id, object payload) =>
        client.PutAsJsonAsync($"/event-authorizations/{id}", payload, Ct);

    private static async Task<EventAuthorizationRecord> UpdateAsync(
        HttpClient client, EventAuthorizationRecord source, params object[] rules)
    {
        var response = await PutAsync(client, source.Id, Payload(source, rules));
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        return (await response.Content.ReadFromJsonAsync<EventAuthorizationRecord>(Ct))!;
    }

    private static async Task<EventAuthorizationRecord> PutOkAsync(
        HttpClient client, EventAuthorizationRecord source, object contact)
    {
        var response = await PutAsync(client, source.Id,
            Payload(source.Name, source.StartsAtUtc, source.EndsAtUtc, contact, Rule("Van", 1)));
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        return (await response.Content.ReadFromJsonAsync<EventAuthorizationRecord>(Ct))!;
    }

    private static async Task<EventAuthorizationRecord> FindAsync(HttpClient client, string name) =>
        Assert.Single((await client.GetFromJsonAsync<PagedEventAuthorizations>(
            $"/event-authorizations?name={Uri.EscapeDataString(name)}", Ct))!.Items);

    private static Task<HttpResponseMessage> TryEnterAsync(HttpClient client, int eventId, string plate, string vehicleType) =>
        client.PostAsJsonAsync("/access-records/entries", new
        {
            driverName = $"Condutor fictício {plate}",
            plate,
            objective = "Participação em evento",
            categoryName = AccessCategoryNames.Event,
            vehicleType,
            eventAuthorizationId = eventId
        }, Ct);

    private static async Task<VehicleAccessRecord> EnterAsync(HttpClient client, int eventId, string plate, string vehicleType)
    {
        var response = await TryEnterAsync(client, eventId, plate, vehicleType);
        Assert.Equal(HttpStatusCode.Created, response.StatusCode);
        return (await response.Content.ReadFromJsonAsync<VehicleAccessRecord>(Ct))!;
    }

    private static async Task ExitAsync(HttpClient client, int accessId) =>
        (await client.PostAsync($"/access-records/{accessId}/exit", null, Ct)).EnsureSuccessStatusCode();

    private async Task<HttpClient> LoginAsync(string profileName)
    {
        using var scope = factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<ControleAcessoVeiculosDbContext>();
        var profile = await db.Perfis.SingleOrDefaultAsync(item => item.Nome == profileName, Ct);
        if (profile is null)
        {
            profile = new Perfil(profileName);
            db.Perfis.Add(profile);
        }

        var person = new Pessoa($"Operador fictício {Guid.NewGuid():N}");
        db.Pessoas.Add(person);
        await db.SaveChangesAsync(Ct);
        var email = $"editing-{Guid.NewGuid():N}@example.test";
        var hash = scope.ServiceProvider.GetRequiredService<IPasswordHashService>().Hash(Password);
        db.Usuarios.Add(new Usuario(email, hash, person.Id, profile.Id));
        await db.SaveChangesAsync(Ct);

        var client = factory.CreateClient();
        var login = await client.PostAsJsonAsync("/auth/login", new { email, password = Password }, Ct);
        login.EnsureSuccessStatusCode();
        using var body = JsonDocument.Parse(await login.Content.ReadAsStringAsync(Ct));
        client.DefaultRequestHeaders.Authorization =
            new AuthenticationHeaderValue("Bearer", body.RootElement.GetProperty("accessToken").GetString());
        return client;
    }
}
