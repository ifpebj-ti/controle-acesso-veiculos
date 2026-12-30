using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json;
using ControleAcessoVeiculos.API.Endpoints;
using ControleAcessoVeiculos.Application.AccessRecords;
using ControleAcessoVeiculos.Application.Authentication;
using ControleAcessoVeiculos.Application.Authorization;
using ControleAcessoVeiculos.Application.Contingency;
using ControleAcessoVeiculos.Domain.Entities;
using ControleAcessoVeiculos.Domain.Enums;
using ControleAcessoVeiculos.Infrastructure.AccessRecords;
using ControleAcessoVeiculos.Infrastructure.Contingency;
using ControleAcessoVeiculos.Infrastructure.Data;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Diagnostics;
using Microsoft.Extensions.DependencyInjection;
namespace ControleAcessoVeiculos.IntegrationTests;

[Collection(IntegrationTestCollection.Name)]
public sealed class PaperReconciliationTests(ApiFactory factory)
{
    private static CancellationToken Ct => TestContext.Current.CancellationToken;
    private const string Password = "Fictitious-Paper-Test-123!";
    private const string Reason = "Conferência da folha fictícia concluída.";
    [Theory]
    [InlineData(ProfileNames.Doorman, false)]
    [InlineData(ProfileNames.SecurityGuard, true)]
    [InlineData(ProfileNames.TransportationDepartment, true)]
    public async Task ImportPreservesTimesAndReturnsOriginalReceiptOnReplay(string profile, bool closed)
    {
        using var manager = factory.CreateClient();
        await LoginAsync(manager, ProfileNames.TransportationDepartment);
        var incident = await IncidentAsync(manager);
        using var client = factory.CreateClient();
        var actor = await LoginAsync(client, profile);
        var request = Request(incident.IncidentId, closed);
        var first = await ImportAsync(client, request);
        var repeated = await ImportAsync(client, request);
        Assert.Equal(first, repeated);
        Assert.Equal("Pendente", first.ReviewStatus);
        using var scope = factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<ControleAcessoVeiculosDbContext>();
        var access = await db.RegistrosAcesso.SingleAsync(x => x.Id == first.AccessRecordId, Ct);
        var row = await db.ReconciliacoesContingencia.SingleAsync(x => x.RegistroAcessoId == access.Id, Ct);
        var observed = DateTimeOffset.Parse(request.ObservedEntryAt).UtcDateTime;
        Assert.Equal(observed.AddTicks(-(observed.Ticks % 10)), access.DataHoraEntrada);
        Assert.Equal(closed ? StatusRegistroAcesso.Encerrado : StatusRegistroAcesso.Aberto, access.Status);
        Assert.Equal(actor, row.DigitadoPorId);
        Assert.Equal(request.PaperAuthorReference, row.ReferenciaAutorPapel);
        Assert.True(row.DigitadoEmUtc > row.EntradaObservadaUtc);
        Assert.Equal(first.ImportedAtUtc, row.DigitadoEmUtc);
        Assert.Equal(1, await db.Auditorias.CountAsync(x => x.Entidade == nameof(ReconciliacaoContingencia) &&
            x.RegistroId == access.Id && x.Detalhes == "paper_imported", Ct));
        var accessAudits = await db.Auditorias.Where(x => x.Entidade == nameof(RegistroAcesso) && x.RegistroId == access.Id).ToListAsync(Ct);
        Assert.All(accessAudits, audit => Assert.True(audit.DataHora > access.DataHoraEntrada));
        using var auditPayload = System.Text.Json.JsonDocument.Parse(Assert.Single(accessAudits).DadosNovos!);
        Assert.Equal(access.Status.ToString(), auditPayload.RootElement.GetProperty("status").GetString());
        if (!closed)
        {
            var open = await client.GetFromJsonAsync<List<VehicleAccessRecord>>("/access-records/open", Ct);
            Assert.Equal("Pendente", Assert.Single(open!, x => x.Id == access.Id).PaperReviewStatus);
            var exit = await client.PostAsync($"/access-records/{access.Id}/exit", null, Ct);
            Assert.Equal(HttpStatusCode.OK, exit.StatusCode);
            Assert.Equal("Pendente", (await exit.Content.ReadFromJsonAsync<VehicleAccessRecord>(Ct))!.PaperReviewStatus);
        }
    }
    [Fact]
    public async Task PaperLineNeverHasAnExitDeadline()
    {
        using var manager = factory.CreateClient();
        await LoginAsync(manager, ProfileNames.TransportationDepartment);
        var incident = await IncidentAsync(manager);
        using var client = factory.CreateClient();
        await LoginAsync(client, ProfileNames.Doorman);
        var request = Request(incident.IncidentId, false);
        request = request with { Entry = request.Entry with { CategoryName = AccessCategoryNames.MotorcycleTaxi } };
        // The import has no such field, so a client that sends it changes nothing.
        var body = System.Text.Json.JsonSerializer.SerializeToNode(request, System.Text.Json.JsonSerializerOptions.Web)!;
        body["entry"]!["exitDeadlineMinutes"] = 5;

        using var response = await client.PostAsJsonAsync("/paper-reconciliation/imports", body, Ct);
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        var receipt = await response.Content.ReadFromJsonAsync<PaperReconciliationReceipt>(Ct);

        var open = await client.GetFromJsonAsync<List<VehicleAccessRecord>>("/access-records/open", Ct);
        Assert.Null(Assert.Single(open!, item => item.Id == receipt!.AccessRecordId).ExitDeadlineAtUtc);
        using var extension = await client.PostAsJsonAsync(
            $"/access-records/{receipt!.AccessRecordId}/exit-deadline/extension",
            new { minutes = 5, expectedExitDeadlineAtUtc = DateTimeOffset.UtcNow }, Ct);
        Assert.Equal(HttpStatusCode.Conflict, extension.StatusCode);
        Assert.Contains("AccessWithoutExitDeadline", await extension.Content.ReadAsStringAsync(Ct));
        Assert.Equal(receipt, await ImportAsync(client, request));
    }

    [Fact]
    public async Task ChangedReplayOrDuplicateLineIsExplicitConflict()
    {
        using var manager = factory.CreateClient();
        await LoginAsync(manager, ProfileNames.TransportationDepartment);
        var incident = await IncidentAsync(manager);
        using var client = factory.CreateClient();
        await LoginAsync(client, ProfileNames.Doorman);
        var request = Request(incident.IncidentId, true);
        await ImportAsync(client, request);
        Assert.Equal(HttpStatusCode.Conflict, (await client.PostAsJsonAsync("/paper-reconciliation/imports",
            request with { Justification = "Uma justificativa diferente da primeira." }, Ct)).StatusCode);
        Assert.Equal(HttpStatusCode.Conflict, (await client.PostAsJsonAsync("/paper-reconciliation/imports",
            request with { RequestKey = Guid.NewGuid() }, Ct)).StatusCode);
        using var other = factory.CreateClient();
        await LoginAsync(other, ProfileNames.SecurityGuard);
        Assert.Equal(HttpStatusCode.Conflict, (await other.PostAsJsonAsync("/paper-reconciliation/imports",
            request with { RequestKey = Guid.NewGuid() }, Ct)).StatusCode);
    }
    [Theory]
    [InlineData(false)]
    [InlineData(true)]
    public async Task IndependentReviewIsTerminalAndPreservesOperationalExit(bool accept)
    {
        using var manager = factory.CreateClient();
        var reviewer = await LoginAsync(manager, ProfileNames.TransportationDepartment);
        var incident = await IncidentAsync(manager);
        using var client = factory.CreateClient();
        var importer = await LoginAsync(client, ProfileNames.Doorman);
        var receipt = await ImportAsync(client, Request(incident.IncidentId, false));
        using (var scope = factory.Services.CreateScope())
        {
            var store = scope.ServiceProvider.GetRequiredService<IPaperReconciliationStore>();
            Assert.Equal(PaperReconciliationStatus.Forbidden,
                (await store.TryReviewAsync(receipt.AccessRecordId, accept, Reason, importer, DateTime.UtcNow, Ct)).Status);
        }
        Assert.Equal(HttpStatusCode.Forbidden, (await client.PostAsJsonAsync($"/paper-reconciliation/imports/{receipt.AccessRecordId}/review", new { accept, reason = Reason }, Ct)).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await client.PostAsync($"/access-records/{receipt.AccessRecordId}/exit", null, Ct)).StatusCode);
        var uri = $"/paper-reconciliation/imports/{receipt.AccessRecordId}/review";
        Assert.Equal(HttpStatusCode.OK, (await manager.PostAsJsonAsync(uri, new { accept, reason = Reason }, Ct)).StatusCode);
        using var readScope = factory.Services.CreateScope();
        var db = readScope.ServiceProvider.GetRequiredService<ControleAcessoVeiculosDbContext>();
        var first = await db.ReconciliacoesContingencia.AsNoTracking().SingleAsync(x => x.RegistroAcessoId == receipt.AccessRecordId, Ct);
        Assert.Equal(reviewer, first.ConferidoPorId);
        Assert.Equal(accept ? StatusConferenciaContingencia.Conferida : StatusConferenciaContingencia.Recusada, first.Status);
        Assert.Equal(HttpStatusCode.OK, (await manager.PostAsJsonAsync(uri, new { accept, reason = Reason }, Ct)).StatusCode);
        Assert.Equal(HttpStatusCode.Conflict, (await manager.PostAsJsonAsync(uri, new { accept = !accept, reason = Reason }, Ct)).StatusCode);
        var after = await db.ReconciliacoesContingencia.AsNoTracking().SingleAsync(x => x.RegistroAcessoId == receipt.AccessRecordId, Ct);
        Assert.Equal(first.ConferidoEmUtc, after.ConferidoEmUtc);
        Assert.Equal(1, await db.Auditorias.CountAsync(x => x.Entidade == nameof(ReconciliacaoContingencia) && x.RegistroId == receipt.AccessRecordId && x.Detalhes == "paper_reviewed", Ct));
        Assert.Equal(StatusRegistroAcesso.Encerrado, (await db.RegistrosAcesso.SingleAsync(x => x.Id == receipt.AccessRecordId, Ct)).Status);
    }
    [Fact]
    public async Task RefusedLineLeavesTheReportAndStaysInTheHistory()
    {
        using var manager = factory.CreateClient();
        await LoginAsync(manager, ProfileNames.TransportationDepartment);
        using var client = factory.CreateClient();
        await LoginAsync(client, ProfileNames.Doorman);
        // One driver and one plate for the three lines, so the filters below see only them.
        var template = Request(Guid.Empty, false).Entry;
        var start = DateTimeOffset.UtcNow.AddHours(-2);
        var ids = new List<int>();
        for (var line = 0; line < 3; line++)
        {
            var incident = await IncidentAsync(manager);
            var request = Request(incident.IncidentId, true) with
            {
                Entry = template,
                ObservedEntryAt = start.AddMinutes(line * 10.0).ToString("O"),
                ObservedExitAt = start.AddMinutes((line * 10.0) + 5).ToString("O"),
            };
            ids.Add((await ImportAsync(client, request)).AccessRecordId);
        }

        var (accepted, refused, pending) = (ids[0], ids[1], ids[2]);
        async Task ReviewAsync(int id, bool accept) => Assert.Equal(HttpStatusCode.OK,
            (await manager.PostAsJsonAsync($"/paper-reconciliation/imports/{id}/review", new { accept, reason = Reason }, Ct)).StatusCode);
        await ReviewAsync(accepted, true);
        await ReviewAsync(refused, false);

        var today = DateOnly.FromDateTime(DateTime.UtcNow);
        var report = await manager.GetFromJsonAsync<JsonElement>(
            $"/reports/vehicle-movements?from={today.AddDays(-1):yyyy-MM-dd}&to={today:yyyy-MM-dd}&plate={template.Plate}", Ct);
        Assert.Equal(2, report.GetProperty("totalCount").GetInt32());
        Assert.Equal([pending, accepted],
            report.GetProperty("items").EnumerateArray().Select(item => item.GetProperty("id").GetInt32()));

        var history = await manager.GetFromJsonAsync<JsonElement>(
            $"/access-records/history?plate={template.Plate}", Ct);
        Assert.Contains(refused,
            history.GetProperty("items").EnumerateArray().Select(item => item.GetProperty("id").GetInt32()));
    }
    [Fact]
    public async Task AnotherPlateDoesNotFreeTheLineWhileTheRefusedAccessIsOpen()
    {
        using var manager = factory.CreateClient();
        await LoginAsync(manager, ProfileNames.TransportationDepartment);
        using var client = factory.CreateClient();
        await LoginAsync(client, ProfileNames.Doorman);
        var incident = await IncidentAsync(manager);
        var wrong = Request(incident.IncidentId, false);
        var first = await ImportAsync(client, wrong);
        await RefuseAsync(manager, first.AccessRecordId);
        var right = wrong with
        {
            RequestKey = Guid.NewGuid(),
            Entry = wrong.Entry with { Plate = TestPlate.From(Guid.NewGuid().ToString("N")) },
        };

        await AssertRefusedAsync(client, right, "paper_refused_access_open");

        Assert.Equal(HttpStatusCode.OK, (await client.PostAsync($"/access-records/{first.AccessRecordId}/exit", null, Ct)).StatusCode);
        await ImportAsync(client, right);
    }
    [Fact]
    public async Task PaperLineWaitsForTheFirstEntryOfANewPlate()
    {
        using var manager = factory.CreateClient();
        await LoginAsync(manager, ProfileNames.TransportationDepartment);
        using var client = factory.CreateClient();
        var actorId = await LoginAsync(client, ProfileNames.Doorman);
        // The outage ends while the entry below, already inside it, is not committed yet.
        var now = DateTimeOffset.UtcNow;
        var incident = await IncidentAsync(manager);
        var line = Request(incident.IncidentId, true);
        var entry = new VehicleEntryData("Condutor fictício digital", line.Entry.Plate!, "Visita fictícia",
            "Visitante", null, null, null, null, null, null, null, null, null, null, null);
        var pause = new PauseAfterFirstSave();
        string connection;
        using (var scope = factory.Services.CreateScope())
            connection = scope.ServiceProvider.GetRequiredService<ControleAcessoVeiculosDbContext>().Database.GetConnectionString()!;
        await using var db = new ControleAcessoVeiculosDbContext(
            new DbContextOptionsBuilder<ControleAcessoVeiculosDbContext>().UseNpgsql(connection).AddInterceptors(pause).Options);
        var digital = new VehicleAccessStore(db, TimeZoneInfo.Utc).TryRegisterEntryAsync(
            entry, actorId, now.AddMinutes(-100).UtcDateTime, null, Ct);
        await pause.Saved.WaitAsync(TimeSpan.FromSeconds(10), Ct);

        var import = client.PostAsJsonAsync("/paper-reconciliation/imports", line, Ct);
        await WaitForAdvisoryLockAsync();
        pause.Release();
        Assert.Equal(VehicleAccessStoreRegistrationStatus.Success, (await digital).Status);

        var response = await import;
        Assert.Equal(HttpStatusCode.Conflict, response.StatusCode);
        Assert.Contains("paper_access_overlap", await response.Content.ReadAsStringAsync(Ct), StringComparison.Ordinal);
    }
    // Bounded: without the plate lock nothing waits here and the test fails.
    private async Task WaitForAdvisoryLockAsync()
    {
        using var scope = factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<ControleAcessoVeiculosDbContext>();
        for (var attempt = 0; attempt < 50; attempt++)
        {
            if (await db.Database.SqlQuery<int>(
                $"SELECT count(*)::int AS \"Value\" FROM pg_locks WHERE locktype = 'advisory' AND NOT granted").SingleAsync(Ct) > 0)
                return;
            await Task.Delay(50, Ct);
        }
        Assert.Fail("The import did not wait for the entry in progress.");
    }
    [Fact]
    public async Task RefusedLineLeavesTheDailySummaryWhenItsAccessCloses()
    {
        using var manager = factory.CreateClient();
        await LoginAsync(manager, ProfileNames.TransportationDepartment);
        using var client = factory.CreateClient();
        await LoginAsync(client, ProfileNames.Doorman);
        const string category = "Permanência excepcional";
        var incident = await IncidentAsync(manager);
        var template = Request(incident.IncidentId, false);
        var wrong = template with { Entry = template.Entry with { CategoryName = category } };
        var entryAt = DateTimeOffset.Parse(wrong.ObservedEntryAt, System.Globalization.CultureInfo.InvariantCulture);
        var day = DateOnly.FromDateTime(entryAt.ToOffset(TimeSpan.FromHours(-3)).DateTime);
        async Task<int> CountedAsync()
        {
            var summary = await manager.GetFromJsonAsync<JsonElement>($"/operations/daily-summary?date={day:yyyy-MM-dd}", Ct);
            return summary.GetProperty("accessCategories").EnumerateArray()
                .Where(item => item.GetProperty("label").GetString() == category)
                .Sum(item => item.GetProperty("count").GetInt32());
        }

        var before = await CountedAsync();
        var first = await ImportAsync(client, wrong);
        await RefuseAsync(manager, first.AccessRecordId);
        // The vehicle is still on campus, so the day still counts it.
        Assert.Equal(before + 1, await CountedAsync());

        Assert.Equal(HttpStatusCode.OK, (await client.PostAsync($"/access-records/{first.AccessRecordId}/exit", null, Ct)).StatusCode);
        Assert.Equal(before, await CountedAsync());

        var second = await ImportAsync(client, wrong with { RequestKey = Guid.NewGuid() });
        Assert.Equal(before + 1, await CountedAsync());

        // Both lines have the same number: the refused one comes first on every page,
        // even after an update moves it to the end of the table.
        using (var scope = factory.Services.CreateScope())
            await scope.ServiceProvider.GetRequiredService<ControleAcessoVeiculosDbContext>().ReconciliacoesContingencia
                .Where(x => x.RegistroAcessoId == first.AccessRecordId)
                .ExecuteUpdateAsync(x => x.SetProperty(y => y.MotivoConferencia, Reason + " Revista."), Ct);
        async Task<int> LineAtAsync(int page) => (await QueueAsync(manager,
            $"?incidentId={incident.IncidentId}&pageSize=1&page={page}")).Items.Single().AccessRecordId;
        Assert.Equal(first.AccessRecordId, await LineAtAsync(1));
        Assert.Equal(second.AccessRecordId, await LineAtAsync(2));
    }
    [Fact]
    public async Task RefusedLineCanBeTypedAgainOnlyAfterItIsRefusedAndClosed()
    {
        using var manager = factory.CreateClient();
        await LoginAsync(manager, ProfileNames.TransportationDepartment);
        using var client = factory.CreateClient();
        await LoginAsync(client, ProfileNames.Doorman);
        var incident = await IncidentAsync(manager);
        var wrong = Request(incident.IncidentId, false);
        var first = await ImportAsync(client, wrong);
        var right = wrong with
        {
            RequestKey = Guid.NewGuid(),
            Entry = wrong.Entry with { DriverName = "Condutor fictício corrigido" },
        };
        async Task<string> RefusalAsync()
        {
            var response = await client.PostAsJsonAsync("/paper-reconciliation/imports", right, Ct);
            Assert.Equal(HttpStatusCode.Conflict, response.StatusCode);
            return await response.Content.ReadAsStringAsync(Ct);
        }

        Assert.Contains("paper_line_already_imported", await RefusalAsync(), StringComparison.Ordinal);
        Assert.Equal(HttpStatusCode.OK, (await manager.PostAsJsonAsync(
            $"/paper-reconciliation/imports/{first.AccessRecordId}/review", new { accept = false, reason = Reason }, Ct)).StatusCode);
        // The vehicle still counts as inside until someone registers the exit.
        Assert.Contains("paper_refused_access_open", await RefusalAsync(), StringComparison.Ordinal);
        Assert.Equal(HttpStatusCode.OK, (await client.PostAsync($"/access-records/{first.AccessRecordId}/exit", null, Ct)).StatusCode);

        var second = await ImportAsync(client, right);
        Assert.NotEqual(first.AccessRecordId, second.AccessRecordId);
        await AssertSameClosureAsync(first.AccessRecordId, second.AccessRecordId);
        Assert.Contains("paper_line_already_imported",
            await (await client.PostAsJsonAsync("/paper-reconciliation/imports", right with { RequestKey = Guid.NewGuid() }, Ct))
                .Content.ReadAsStringAsync(Ct), StringComparison.Ordinal);
        // Retrying the refused request returns its own receipt, never the new line.
        Assert.Equal(first.AccessRecordId, (await ImportAsync(client, wrong)).AccessRecordId);

        using var scope = factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<ControleAcessoVeiculosDbContext>();
        Assert.Equal(2, await db.ReconciliacoesContingencia.CountAsync(x => x.IncidenteId == incident.IncidentId, Ct));
    }
    [Theory]
    [InlineData(false)]
    [InlineData(true)]
    public async Task LineTypedAgainKeepsTheRegisteredClosureEvenAfterALaterEntry(bool exceptional)
    {
        using var manager = factory.CreateClient();
        await LoginAsync(manager, ProfileNames.TransportationDepartment);
        using var client = factory.CreateClient();
        await LoginAsync(client, ProfileNames.Doorman);
        var incident = await IncidentAsync(manager);
        var wrong = Request(incident.IncidentId, false);
        var first = await ImportAsync(client, wrong);
        // The sheet ended an hour ago. The vehicle leaves now, which the sheet can never show.
        var closure = exceptional
            ? await client.PostAsJsonAsync($"/access-records/{first.AccessRecordId}/exceptional-closure",
                new { reason = "RegistroDeSaidaOmitido", observation = "Saída fictícia sem registro no horário." }, Ct)
            : await client.PostAsync($"/access-records/{first.AccessRecordId}/exit", null, Ct);
        Assert.Equal(HttpStatusCode.OK, closure.StatusCode);
        Assert.Equal(HttpStatusCode.Created, (await client.PostAsJsonAsync("/access-records/entries", new
        {
            driverName = "Condutor fictício posterior",
            plate = wrong.Entry.Plate,
            objective = "Visita fictícia",
            categoryName = "Visitante"
        }, Ct)).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await manager.PostAsJsonAsync(
            $"/paper-reconciliation/imports/{first.AccessRecordId}/review", new { accept = false, reason = Reason }, Ct)).StatusCode);

        var second = await ImportAsync(client, wrong with
        {
            RequestKey = Guid.NewGuid(),
            Entry = wrong.Entry with { DriverName = "Condutor fictício corrigido" },
        });

        await AssertSameClosureAsync(first.AccessRecordId, second.AccessRecordId);
        // The same person closed and typed, but the history keeps the time of the closure.
        var history = await manager.GetFromJsonAsync<PagedVehicleAccessResult>(
            $"/access-records/history?plate={wrong.Entry.Plate}", Ct);
        Assert.Equal(await LimitAsync(first.AccessRecordId),
            history!.Items.Single(x => x.Id == second.AccessRecordId).RegularizedAtUtc);
    }
    private async Task AssertSameClosureAsync(int refusedId, int typedAgainId)
    {
        using var scope = factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<ControleAcessoVeiculosDbContext>();
        var refused = await db.RegistrosAcesso.AsNoTracking().SingleAsync(x => x.Id == refusedId, Ct);
        var typedAgain = await db.RegistrosAcesso.AsNoTracking().SingleAsync(x => x.Id == typedAgainId, Ct);
        Assert.Equal(StatusRegistroAcesso.Encerrado, typedAgain.Status);
        Assert.Equal(
            (refused.DataHoraSaida, refused.DataHoraRegularizacao, refused.TipoEncerramento, refused.MotivoEncerramentoExcepcional,
                refused.ObservacaoEncerramentoExcepcional, refused.EncerradoPorId),
            (typedAgain.DataHoraSaida, typedAgain.DataHoraRegularizacao, typedAgain.TipoEncerramento, typedAgain.MotivoEncerramentoExcepcional,
                typedAgain.ObservacaoEncerramentoExcepcional, typedAgain.EncerradoPorId));
        Assert.Contains($"\"closureRepeatedFrom\":{refusedId}", (await db.Auditorias.AsNoTracking().SingleAsync(
            x => x.RegistroId == typedAgainId && x.Detalhes == "paper_imported", Ct)).DadosNovos!.Replace(" ", "", StringComparison.Ordinal),
            StringComparison.Ordinal);
        Assert.Null((await db.ReconciliacoesContingencia.AsNoTracking()
            .SingleAsync(x => x.RegistroAcessoId == typedAgainId, Ct)).SaidaObservadaNoPapelUtc);
    }
    [Fact]
    public async Task AnotherPlateDoesNotReceiveTheClosureOfTheRefusedVehicle()
    {
        using var manager = factory.CreateClient();
        await LoginAsync(manager, ProfileNames.TransportationDepartment);
        using var client = factory.CreateClient();
        await LoginAsync(client, ProfileNames.Doorman);
        var incident = await IncidentAsync(manager);
        var wrong = Request(incident.IncidentId, false);
        var first = await ImportAsync(client, wrong);
        Assert.Equal(HttpStatusCode.OK, (await client.PostAsync($"/access-records/{first.AccessRecordId}/exit", null, Ct)).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await manager.PostAsJsonAsync(
            $"/paper-reconciliation/imports/{first.AccessRecordId}/review", new { accept = false, reason = Reason }, Ct)).StatusCode);

        var second = await ImportAsync(client, wrong with
        {
            RequestKey = Guid.NewGuid(),
            Entry = wrong.Entry with { Plate = TestPlate.From(Guid.NewGuid().ToString("N")) },
        });

        using var scope = factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<ControleAcessoVeiculosDbContext>();
        Assert.Equal(StatusRegistroAcesso.Aberto, (await db.RegistrosAcesso.SingleAsync(x => x.Id == second.AccessRecordId, Ct)).Status);
    }
    [Fact]
    public async Task ExitTypedFromTheRefusedPaperIsNotRepeated()
    {
        using var manager = factory.CreateClient();
        await LoginAsync(manager, ProfileNames.TransportationDepartment);
        using var client = factory.CreateClient();
        await LoginAsync(client, ProfileNames.Doorman);
        var incident = await IncidentAsync(manager);
        var wrong = Request(incident.IncidentId, true);
        var first = await ImportAsync(client, wrong);
        Assert.Equal(HttpStatusCode.OK, (await manager.PostAsJsonAsync(
            $"/paper-reconciliation/imports/{first.AccessRecordId}/review", new { accept = false, reason = Reason }, Ct)).StatusCode);
        var second = await ImportAsync(client, wrong with { RequestKey = Guid.NewGuid(), ObservedExitAt = null });
        using var scope = factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<ControleAcessoVeiculosDbContext>();
        Assert.Equal(StatusRegistroAcesso.Aberto, (await db.RegistrosAcesso.SingleAsync(x => x.Id == second.AccessRecordId, Ct)).Status);
    }
    [Theory]
    [InlineData(ProfileNames.Doorman)]
    [InlineData(ProfileNames.SecurityGuard)]
    [InlineData(ProfileNames.TransportationDepartment)]
    public async Task ExitNobodyRecordedClosesTheLineWithoutInventingATime(string profile)
    {
        using var manager = factory.CreateClient();
        await LoginAsync(manager, ProfileNames.TransportationDepartment);
        var incident = await IncidentAsync(manager);
        using var client = factory.CreateClient();
        var typist = await LoginAsync(client, profile);
        var request = Request(incident.IncidentId, false);
        using var gate = factory.CreateClient();
        await LoginAsync(gate, ProfileNames.Doorman);
        var entered = await gate.PostAsJsonAsync("/access-records/entries",
            request.Entry with { DriverName = "Condutor fictício posterior" }, Ct);
        Assert.Equal(HttpStatusCode.Created, entered.StatusCode);
        var laterId = (await entered.Content.ReadFromJsonAsync<VehicleAccessRecord>(Ct))!.Id;

        await AssertRefusedAsync(client, request, "paper_exit_not_recorded");
        using var scope = factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<ControleAcessoVeiculosDbContext>();
        Assert.False(await db.Pessoas.AnyAsync(x => x.Nome == request.Entry.DriverName, Ct));
        Assert.False(await db.ReconciliacoesContingencia.AnyAsync(x => x.IncidenteId == incident.IncidentId, Ct));

        var confirmed = request with { RequestKey = Guid.NewGuid(), ExitNotRecorded = true };
        var receipt = await ImportAsync(client, confirmed);
        Assert.Equal(receipt, await ImportAsync(client, confirmed));
        await AssertRefusedAsync(client, confirmed with { ExitNotRecorded = false }, "paper_request_changed");

        var later = await db.RegistrosAcesso.AsNoTracking().SingleAsync(x => x.Id == laterId, Ct);
        Assert.Equal(StatusRegistroAcesso.Aberto, later.Status);
        var access = await db.RegistrosAcesso.AsNoTracking().SingleAsync(x => x.Id == receipt.AccessRecordId, Ct);
        Assert.Equal((StatusRegistroAcesso.Encerrado, TipoEncerramentoAcesso.Excepcional,
                MotivoEncerramentoExcepcional.RegistroDeSaidaOmitido, typist),
            (access.Status, access.TipoEncerramento, access.MotivoEncerramentoExcepcional, access.EncerradoPorId));
        Assert.Null(access.DataHoraSaida);
        Assert.Equal(later.DataHoraEntrada, access.DataHoraRegularizacao);
        Assert.Contains("não anotada", access.ObservacaoEncerramentoExcepcional, StringComparison.Ordinal);
        var line = await db.ReconciliacoesContingencia.AsNoTracking().SingleAsync(x => x.RegistroAcessoId == access.Id, Ct);
        Assert.Null(line.SaidaObservadaNoPapelUtc);
        Assert.True(line.DigitadoEmUtc > later.DataHoraEntrada);
        using var audit = JsonDocument.Parse((await db.Auditorias.AsNoTracking().SingleAsync(
            x => x.RegistroId == access.Id && x.Detalhes == "paper_imported", Ct)).DadosNovos!);
        Assert.True(audit.RootElement.GetProperty("exitNotRecorded").GetBoolean());
        Assert.Equal(later.DataHoraEntrada, audit.RootElement.GetProperty("leftBeforeUtc").GetDateTime());
        Assert.False(audit.RootElement.TryGetProperty("closureRepeatedFrom", out _));

        // The history says when it was typed, not when the vehicle came back.
        var history = await manager.GetFromJsonAsync<PagedVehicleAccessResult>(
            $"/access-records/history?plate={request.Entry.Plate}", Ct);
        Assert.Equal(line.DigitadoEmUtc, history!.Items.Single(x => x.Id == access.Id).RegularizedAtUtc);
        var today = DateOnly.FromDateTime(DateTime.UtcNow);
        var report = await manager.GetFromJsonAsync<JsonElement>(
            $"/reports/vehicle-movements?from={today.AddDays(-1):yyyy-MM-dd}&to={today:yyyy-MM-dd}&plate={request.Entry.Plate}", Ct);
        var item = report.GetProperty("items").EnumerateArray().Single(x => x.GetProperty("id").GetInt32() == access.Id);
        Assert.Equal(("Encerrado", "Excepcional", JsonValueKind.Null), (item.GetProperty("status").GetString(),
            item.GetProperty("closureType").GetString(), item.GetProperty("exitAtUtc").ValueKind));
    }
    [Fact]
    public async Task ExitNobodyRecordedIsAskedAgainAfterARefusal()
    {
        using var manager = factory.CreateClient();
        await LoginAsync(manager, ProfileNames.TransportationDepartment);
        using var client = factory.CreateClient();
        await LoginAsync(client, ProfileNames.Doorman);
        var incident = await IncidentAsync(manager);
        // The refused line had an exit that the sheet does not show.
        var wrong = Request(incident.IncidentId, true);
        var refused = await ImportAsync(client, wrong);
        Assert.Equal(HttpStatusCode.Created,
            (await client.PostAsJsonAsync("/access-records/entries", wrong.Entry, Ct)).StatusCode);
        await RefuseAsync(manager, refused.AccessRecordId);
        var right = wrong with { RequestKey = Guid.NewGuid(), ObservedExitAt = null };
        await AssertRefusedAsync(client, right, "paper_exit_not_recorded");
        var first = await ImportAsync(client, right with { ExitNotRecorded = true });

        // A closure without time came with the paper, so it is not repeated either.
        await RefuseAsync(manager, first.AccessRecordId);
        var again = right with { RequestKey = Guid.NewGuid(), ObservedEntryAt = MinutesAgo(100) };
        await AssertRefusedAsync(client, again, "paper_exit_not_recorded");
        await ImportAsync(client, again with { ExitNotRecorded = true });
    }
    [Fact]
    public async Task LineTypedAgainAsksWhenTheRegisteredClosureCoversALaterStay()
    {
        using var manager = factory.CreateClient();
        await LoginAsync(manager, ProfileNames.TransportationDepartment);
        using var client = factory.CreateClient();
        await LoginAsync(client, ProfileNames.Doorman);
        var incident = await IncidentAsync(manager);
        var wrong = Request(incident.IncidentId, false);
        var first = await ImportAsync(client, wrong);
        Assert.Equal(HttpStatusCode.OK, (await client.PostAsJsonAsync($"/access-records/{first.AccessRecordId}/exceptional-closure",
            new { reason = "RegistroDeSaidaOmitido", observation = "Saída fictícia sem registro no horário." }, Ct)).StatusCode);
        await RefuseAsync(manager, first.AccessRecordId);
        var later = await ImportAsync(client, wrong with
        {
            RequestKey = Guid.NewGuid(),
            LineNumber = 2,
            ObservedEntryAt = MinutesAgo(90),
            ObservedExitAt = MinutesAgo(80)
        });

        var right = wrong with { RequestKey = Guid.NewGuid() };
        await AssertRefusedAsync(client, right, "paper_exit_not_recorded");
        var second = await ImportAsync(client, right with { ExitNotRecorded = true });

        await AssertLeftWhenTheNextStayStartsAsync(second.AccessRecordId, later.AccessRecordId);
    }
    [Theory]
    [InlineData(true)]
    [InlineData(false)]
    public async Task LinesTypedInTheOrderOfTheSheetShortenTheUnrecordedExit(bool withExit)
    {
        using var manager = factory.CreateClient();
        await LoginAsync(manager, ProfileNames.TransportationDepartment);
        using var client = factory.CreateClient();
        var firstTypist = await LoginAsync(client, ProfileNames.Doorman);
        using var other = factory.CreateClient();
        var secondTypist = await LoginAsync(other, ProfileNames.SecurityGuard);
        var incident = await IncidentAsync(manager);
        var request = Request(incident.IncidentId, false) with { ExitNotRecorded = true };
        var entered = await client.PostAsJsonAsync("/access-records/entries", request.Entry, Ct);
        Assert.Equal(HttpStatusCode.Created, entered.StatusCode);
        var laterId = (await entered.Content.ReadFromJsonAsync<VehicleAccessRecord>(Ct))!.Id;
        var first = await ImportAsync(client, request);
        await AssertLeftWhenTheNextStayStartsAsync(first.AccessRecordId, laterId);

        var next = request with
        {
            RequestKey = Guid.NewGuid(),
            LineNumber = 2,
            ObservedEntryAt = MinutesAgo(90),
            ObservedExitAt = withExit ? MinutesAgo(80) : null,
            ExitNotRecorded = false
        };
        if (!withExit)
        {
            await AssertRefusedAsync(other, next, "paper_exit_not_recorded");
            // Only a question: the first line keeps its limit.
            await AssertLeftWhenTheNextStayStartsAsync(first.AccessRecordId, laterId);
            next = next with { RequestKey = Guid.NewGuid(), ExitNotRecorded = true };
        }
        var second = await ImportAsync(other, next);

        await AssertLeftWhenTheNextStayStartsAsync(first.AccessRecordId, second.AccessRecordId);
        if (!withExit) await AssertLeftWhenTheNextStayStartsAsync(second.AccessRecordId, laterId);
        using var scope = factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<ControleAcessoVeiculosDbContext>();
        var access = await db.RegistrosAcesso.AsNoTracking().SingleAsync(x => x.Id == first.AccessRecordId, Ct);
        Assert.Equal((firstTypist, secondTypist), (access.EncerradoPorId, access.AtualizadoPorId));
        var audit = await db.Auditorias.AsNoTracking().SingleAsync(
            x => x.RegistroId == access.Id && x.Detalhes == "paper_exit_limit_shortened", Ct);
        Assert.Equal(secondTypist, audit.UsuarioId);
        using var before = JsonDocument.Parse(audit.DadosAnteriores!);
        using var after = JsonDocument.Parse(audit.DadosNovos!);
        Assert.Equal((await db.RegistrosAcesso.AsNoTracking().SingleAsync(x => x.Id == laterId, Ct)).DataHoraEntrada,
            before.RootElement.GetProperty("leftBeforeUtc").GetDateTime());
        Assert.Equal(access.DataHoraRegularizacao, after.RootElement.GetProperty("leftBeforeUtc").GetDateTime());
        Assert.Equal(second.AccessRecordId, after.RootElement.GetProperty("nextAccessRecordId").GetInt32());
        // The history still says when the first line was typed.
        var history = await manager.GetFromJsonAsync<PagedVehicleAccessResult>(
            $"/access-records/history?plate={request.Entry.Plate}", Ct);
        Assert.Equal(first.ImportedAtUtc, history!.Items.Single(x => x.Id == access.Id).RegularizedAtUtc);

        // A third line may still show an earlier limit.
        var third = await ImportAsync(client, next with
        {
            RequestKey = Guid.NewGuid(),
            LineNumber = 3,
            ObservedEntryAt = MinutesAgo(110),
            ObservedExitAt = MinutesAgo(100),
            ExitNotRecorded = false
        });
        await AssertLeftWhenTheNextStayStartsAsync(first.AccessRecordId, third.AccessRecordId);
    }
    [Theory]
    [InlineData("accepted")]
    [InlineData("registered")]
    [InlineData("sameInstant")]
    public async Task OnlyAnUnreviewedUnrecordedExitIsShortened(string limit)
    {
        using var manager = factory.CreateClient();
        await LoginAsync(manager, ProfileNames.TransportationDepartment);
        using var client = factory.CreateClient();
        await LoginAsync(client, ProfileNames.Doorman);
        var incident = await IncidentAsync(manager);
        var request = Request(incident.IncidentId, false);
        PaperReconciliationReceipt first;
        if (limit == "registered")
        {
            first = await ImportAsync(client, request);
            Assert.Equal(HttpStatusCode.OK, (await client.PostAsJsonAsync($"/access-records/{first.AccessRecordId}/exceptional-closure",
                new { reason = "RegistroDeSaidaOmitido", observation = "Saída fictícia sem registro no horário." }, Ct)).StatusCode);
        }
        else
        {
            Assert.Equal(HttpStatusCode.Created,
                (await client.PostAsJsonAsync("/access-records/entries", request.Entry, Ct)).StatusCode);
            first = await ImportAsync(client, request with { ExitNotRecorded = true });
        }
        if (limit == "accepted")
            Assert.Equal(HttpStatusCode.OK, (await manager.PostAsJsonAsync(
                $"/paper-reconciliation/imports/{first.AccessRecordId}/review", new { accept = true, reason = Reason }, Ct)).StatusCode);
        var before = await LimitAsync(first.AccessRecordId);

        await AssertRefusedAsync(client, request with
        {
            RequestKey = Guid.NewGuid(),
            LineNumber = 2,
            ObservedEntryAt = limit == "sameInstant" ? request.ObservedEntryAt : MinutesAgo(90),
            ObservedExitAt = MinutesAgo(80)
        }, "paper_access_overlap");

        Assert.Equal(before, await LimitAsync(first.AccessRecordId));
    }
    [Fact]
    public async Task LineThatReachesTheNextStayKeepsTheLimitOfTheUnrecordedExit()
    {
        using var manager = factory.CreateClient();
        await LoginAsync(manager, ProfileNames.TransportationDepartment);
        using var client = factory.CreateClient();
        await LoginAsync(client, ProfileNames.Doorman);
        var incident = await IncidentAsync(manager);
        var request = Request(incident.IncidentId, false);
        var later = await ImportAsync(client, request with
        {
            RequestKey = Guid.NewGuid(),
            LineNumber = 3,
            ObservedEntryAt = MinutesAgo(90),
            ObservedExitAt = MinutesAgo(80)
        });
        var first = await ImportAsync(client, request with { ExitNotRecorded = true });

        await AssertRefusedAsync(client, request with
        {
            RequestKey = Guid.NewGuid(),
            LineNumber = 2,
            ObservedEntryAt = MinutesAgo(100),
            ObservedExitAt = MinutesAgo(85)
        }, "paper_access_overlap");

        await AssertLeftWhenTheNextStayStartsAsync(first.AccessRecordId, later.AccessRecordId);
    }
    [Fact]
    public async Task ReviewDecidedDuringTheImportNeverChangesAnAcceptedLimit()
    {
        using var manager = factory.CreateClient();
        await LoginAsync(manager, ProfileNames.TransportationDepartment);
        using var client = factory.CreateClient();
        await LoginAsync(client, ProfileNames.Doorman);
        var incident = await IncidentAsync(manager);
        var request = Request(incident.IncidentId, false) with { ExitNotRecorded = true };
        Assert.Equal(HttpStatusCode.Created,
            (await client.PostAsJsonAsync("/access-records/entries", request.Entry, Ct)).StatusCode);
        var first = await ImportAsync(client, request);
        var before = await LimitAsync(first.AccessRecordId);

        using var scope = factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<ControleAcessoVeiculosDbContext>();
        await using var review = await db.Database.BeginTransactionAsync(Ct);
        await db.Database.ExecuteSqlAsync($"SELECT 1 FROM dbo.reconciliacoes_contingencia WHERE registro_acesso_id = {first.AccessRecordId} FOR UPDATE", Ct);
        var import = client.PostAsJsonAsync("/paper-reconciliation/imports", request with
        {
            RequestKey = Guid.NewGuid(),
            LineNumber = 2,
            ObservedEntryAt = MinutesAgo(90),
            ObservedExitAt = MinutesAgo(80),
            ExitNotRecorded = false
        }, Ct);
        // The import only answers after the review commits.
        Assert.NotSame(import, await Task.WhenAny(import, Task.Delay(TimeSpan.FromSeconds(1), Ct)));
        var line = await db.ReconciliacoesContingencia.SingleAsync(x => x.RegistroAcessoId == first.AccessRecordId, Ct);
        var reviewerId = await db.IncidentesContingencia.Where(x => x.ChaveIncidente == incident.IncidentId)
            .Select(x => x.CriadoPorId).SingleAsync(Ct);
        line.Conferir(true, reviewerId, Reason, DateTime.UtcNow);
        await db.SaveChangesAsync(Ct);
        await review.CommitAsync(Ct);

        var response = await import;
        Assert.Equal(HttpStatusCode.Conflict, response.StatusCode);
        Assert.Contains("\"paper_access_overlap\"", await response.Content.ReadAsStringAsync(Ct), StringComparison.Ordinal);
        Assert.Equal(before, await LimitAsync(first.AccessRecordId));
    }
    [Fact]
    public async Task OpenStayOfARefusedLineDoesNotProveThatTheVehicleCameBack()
    {
        using var manager = factory.CreateClient();
        await LoginAsync(manager, ProfileNames.TransportationDepartment);
        using var client = factory.CreateClient();
        await LoginAsync(client, ProfileNames.Doorman);
        var incident = await IncidentAsync(manager);
        var request = Request(incident.IncidentId, false);
        var refused = await ImportAsync(client, request with { LineNumber = 2, ObservedEntryAt = MinutesAgo(90) });
        await RefuseAsync(manager, refused.AccessRecordId);

        foreach (var confirmed in new[] { false, true })
            await AssertRefusedAsync(client, request with { RequestKey = Guid.NewGuid(), ExitNotRecorded = confirmed },
                "paper_access_overlap");

        // A stay that was not refused still proves it, when it comes first.
        var proof = await ImportAsync(client, request with
        {
            RequestKey = Guid.NewGuid(),
            LineNumber = 3,
            ObservedEntryAt = MinutesAgo(110),
            ObservedExitAt = MinutesAgo(100)
        });
        var first = await ImportAsync(client, request with { RequestKey = Guid.NewGuid(), ExitNotRecorded = true });
        await AssertLeftWhenTheNextStayStartsAsync(first.AccessRecordId, proof.AccessRecordId);
    }
    [Fact]
    public async Task StayInProgressAtTheObservedEntryIsStillAnOverlap()
    {
        using var manager = factory.CreateClient();
        await LoginAsync(manager, ProfileNames.TransportationDepartment);
        using var client = factory.CreateClient();
        await LoginAsync(client, ProfileNames.Doorman);
        var incident = await IncidentAsync(manager);
        var request = Request(incident.IncidentId, false);
        await ImportAsync(client, request with { ObservedEntryAt = MinutesAgo(130), ObservedExitAt = MinutesAgo(110) });
        // A later stay does not turn the contradiction into a missing exit.
        Assert.Equal(HttpStatusCode.Created,
            (await client.PostAsJsonAsync("/access-records/entries", request.Entry, Ct)).StatusCode);
        foreach (var confirmed in new[] { false, true })
            await AssertRefusedAsync(client, request with
            {
                RequestKey = Guid.NewGuid(),
                LineNumber = 2,
                ExitNotRecorded = confirmed
            }, "paper_access_overlap");
    }
    [Fact]
    public async Task MissingExitCannotBeConfirmedWithoutALaterStayOrWithATypedExit()
    {
        using var manager = factory.CreateClient();
        await LoginAsync(manager, ProfileNames.TransportationDepartment);
        using var client = factory.CreateClient();
        await LoginAsync(client, ProfileNames.Doorman);
        var incident = await IncidentAsync(manager);
        var request = Request(incident.IncidentId, false) with { ExitNotRecorded = true };
        await AssertRefusedAsync(client, request, "paper_exit_confirmation_not_needed");
        var withExit = await client.PostAsJsonAsync("/paper-reconciliation/imports",
            request with { ObservedExitAt = MinutesAgo(90) }, Ct);
        Assert.Equal(HttpStatusCode.BadRequest, withExit.StatusCode);
        Assert.Contains("exitNotRecorded", await withExit.Content.ReadAsStringAsync(Ct), StringComparison.Ordinal);

        var open = await ImportAsync(client, request with { ExitNotRecorded = false });
        using var scope = factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<ControleAcessoVeiculosDbContext>();
        Assert.Equal(StatusRegistroAcesso.Aberto, (await db.RegistrosAcesso.SingleAsync(x => x.Id == open.AccessRecordId, Ct)).Status);
    }
    [Fact]
    public async Task ExitNobodyRecordedOccupiesTheEventSlotUntilTheVehicleReturns()
    {
        var paper = await StartEventPaperAsync(quantity: 1);
        using var client = paper.Client;
        var plate = TestPlate.From(Guid.NewGuid().ToString("N"));
        await ImportAsync(client, paper.Stay(1, -130, -120, plate));
        await ImportAsync(client, paper.Stay(2, -170, null, plate) with { ExitNotRecorded = true });

        await AssertQuotaExceededAsync(client, paper.Stay(3, -150, -140));
        await ImportAsync(client, paper.Stay(3, -120, -110));
        // A full event is another impediment, so nobody is asked about the exit.
        var other = TestPlate.From(Guid.NewGuid().ToString("N"));
        await ImportAsync(client, paper.Stay(4, -100, -90, other));
        await AssertQuotaExceededAsync(client, paper.Stay(5, -160, null, other));
    }
    [Theory]
    [InlineData(true)]
    [InlineData(false)]
    public async Task ConcurrentConfirmationsCreateOneAccess(bool sameKey)
    {
        using var manager = factory.CreateClient();
        await LoginAsync(manager, ProfileNames.TransportationDepartment);
        using var client = factory.CreateClient();
        await LoginAsync(client, ProfileNames.Doorman);
        var incident = await IncidentAsync(manager);
        var request = Request(incident.IncidentId, false) with { ExitNotRecorded = true };
        Assert.Equal(HttpStatusCode.Created,
            (await client.PostAsJsonAsync("/access-records/entries", request.Entry, Ct)).StatusCode);

        var responses = await Task.WhenAll(
            client.PostAsJsonAsync("/paper-reconciliation/imports", request, Ct),
            client.PostAsJsonAsync("/paper-reconciliation/imports",
                sameKey ? request : request with { RequestKey = Guid.NewGuid() }, Ct));

        Assert.Equal(sameKey ? 2 : 1, responses.Count(x => x.StatusCode == HttpStatusCode.OK));
        if (!sameKey)
            Assert.Contains("paper_line_already_imported", await responses.Single(x => x.StatusCode == HttpStatusCode.Conflict)
                .Content.ReadAsStringAsync(Ct), StringComparison.Ordinal);
        using var scope = factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<ControleAcessoVeiculosDbContext>();
        Assert.Equal(1, await db.ReconciliacoesContingencia.CountAsync(x => x.IncidenteId == incident.IncidentId, Ct));
        Assert.Equal(2, await (from access in db.RegistrosAcesso
                               join vehicle in db.Veiculos on access.VeiculoId equals vehicle.Id
                               where vehicle.Placa == request.Entry.Plate
                               select access.Id).CountAsync(Ct));
    }
    private static string MinutesAgo(int minutes) => DateTimeOffset.UtcNow.AddMinutes(-minutes).ToString("O");
    private static async Task RefuseAsync(HttpClient manager, int accessRecordId) => Assert.Equal(HttpStatusCode.OK,
        (await manager.PostAsJsonAsync($"/paper-reconciliation/imports/{accessRecordId}/review",
            new { accept = false, reason = Reason }, Ct)).StatusCode);
    private static async Task AssertRefusedAsync(HttpClient client, PaperImportRequest request, string code)
    {
        var response = await client.PostAsJsonAsync("/paper-reconciliation/imports", request, Ct);
        Assert.Equal(HttpStatusCode.Conflict, response.StatusCode);
        Assert.Contains($"\"{code}\"", await response.Content.ReadAsStringAsync(Ct), StringComparison.Ordinal);
    }
    private async Task<DateTime?> LimitAsync(int accessRecordId)
    {
        using var scope = factory.Services.CreateScope();
        return await scope.ServiceProvider.GetRequiredService<ControleAcessoVeiculosDbContext>().RegistrosAcesso
            .Where(x => x.Id == accessRecordId).Select(x => x.DataHoraRegularizacao).SingleAsync(Ct);
    }
    private async Task AssertLeftWhenTheNextStayStartsAsync(int accessRecordId, int nextId)
    {
        using var scope = factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<ControleAcessoVeiculosDbContext>();
        var access = await db.RegistrosAcesso.AsNoTracking().SingleAsync(x => x.Id == accessRecordId, Ct);
        var next = await db.RegistrosAcesso.AsNoTracking().SingleAsync(x => x.Id == nextId, Ct);
        Assert.Null(access.DataHoraSaida);
        Assert.Equal(next.DataHoraEntrada, access.DataHoraRegularizacao);
    }
    [Fact]
    public async Task RefusedLineFreesItsEventSlot()
    {
        var paper = await StartEventPaperAsync(quantity: 1);
        using var client = paper.Client;
        using var manager = factory.CreateClient();
        await LoginAsync(manager, ProfileNames.TransportationDepartment);
        var first = await ImportAsync(client, paper.Stay(1, -170, -150));
        var again = paper.Stay(1, -170, -150);
        await AssertQuotaExceededAsync(client, again with { LineNumber = 2 });
        Assert.Equal(HttpStatusCode.OK, (await manager.PostAsJsonAsync(
            $"/paper-reconciliation/imports/{first.AccessRecordId}/review", new { accept = false, reason = Reason }, Ct)).StatusCode);
        await ImportAsync(client, again);
    }
    [Fact]
    public async Task ClosedPaperEntryCanPrecedeCurrentOpenEntryButCannotOverlapIt()
    {
        using var manager = factory.CreateClient();
        await LoginAsync(manager, ProfileNames.TransportationDepartment);
        var incident = await IncidentAsync(manager);
        using var client = factory.CreateClient();
        await LoginAsync(client, ProfileNames.Doorman);
        var request = Request(incident.IncidentId, true);
        Assert.Equal(HttpStatusCode.Created, (await client.PostAsJsonAsync("/access-records/entries", request.Entry, Ct)).StatusCode);
        await ImportAsync(client, request);
        var conflict = await client.PostAsJsonAsync("/paper-reconciliation/imports", request with { RequestKey = Guid.NewGuid(), LineNumber = 2 }, Ct);
        Assert.Equal(HttpStatusCode.Conflict, conflict.StatusCode);
        Assert.Contains("paper_access_overlap", await conflict.Content.ReadAsStringAsync(Ct));
    }
    // Minutes before now. The paper line is always observed from 120 to 90 minutes ago.
    [Theory]
    [InlineData(null, 130, false)]
    [InlineData(null, 120, false)]
    [InlineData(null, 110, true)]
    [InlineData(null, 60, true)]
    [InlineData(130, 60, false)]
    [InlineData(null, null, true)]
    public async Task PaperOverlapUsesRegularizationOnlyWhenExitWasNotObserved(
        int? exitMinutesAgo, int? regularizedMinutesAgo, bool overlaps)
    {
        using var manager = factory.CreateClient();
        await LoginAsync(manager, ProfileNames.TransportationDepartment);
        var incident = await IncidentAsync(manager);
        using var client = factory.CreateClient();
        var actor = await LoginAsync(client, ProfileNames.Doorman);
        var request = Request(incident.IncidentId, true);
        var paperEntry = DateTimeOffset.Parse(request.ObservedEntryAt).UtcDateTime;
        DateTime At(int minutesAgo) => paperEntry.AddMinutes(120 - minutesAgo);
        using (var scope = factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<ControleAcessoVeiculosDbContext>();
            var category = await db.CategoriasAcesso.FirstOrDefaultAsync(x => x.Nome == "Visitante", Ct);
            if (category is null) { category = new CategoriaAcesso("Visitante"); db.CategoriasAcesso.Add(category); }
            var person = new Pessoa("Condutor fictício " + Guid.NewGuid().ToString("N"));
            var vehicle = new Veiculo(request.Entry.Plate!, "Automóvel", null, false);
            db.AddRange(person, vehicle);
            await db.SaveChangesAsync(Ct);
            var access = new RegistroAcesso(vehicle.Id, person.Id, category.Id, At(160), "Visita fictícia", actor);
            if (regularizedMinutesAgo is int regularized)
                access.RegistrarEncerramentoExcepcional(MotivoEncerramentoExcepcional.RegistroDeSaidaOmitido,
                    "Regularização fictícia.", exitMinutesAgo is int exit ? At(exit) : null, At(regularized), actor);
            db.RegistrosAcesso.Add(access);
            await db.SaveChangesAsync(Ct);
        }

        var response = await client.PostAsJsonAsync("/paper-reconciliation/imports", request, Ct);

        Assert.Equal(overlaps ? HttpStatusCode.Conflict : HttpStatusCode.OK, response.StatusCode);
        if (overlaps)
            Assert.Contains("paper_access_overlap", await response.Content.ReadAsStringAsync(Ct));
    }
    [Fact]
    public async Task QueueIsPaginatedAndOperatorScoped()
    {
        using var manager = factory.CreateClient();
        await LoginAsync(manager, ProfileNames.TransportationDepartment);
        var incident = await IncidentAsync(manager);
        using var first = factory.CreateClient();
        var firstId = await LoginAsync(first, ProfileNames.Doorman);
        var receipt = await ImportAsync(first, Request(incident.IncidentId, true));
        using var other = factory.CreateClient();
        var otherId = await LoginAsync(other, ProfileNames.SecurityGuard);
        var own = await first.GetFromJsonAsync<PaperReconciliationPage>("/paper-reconciliation/imports?status=Pendente&pageSize=1", Ct);
        Assert.All(own!.Items, x => Assert.Equal(firstId, x.ImportedById));
        var hidden = await other.GetFromJsonAsync<PaperReconciliationPage>("/paper-reconciliation/imports", Ct);
        Assert.Empty(hidden!.Items);
        // The database is shared, so the whole queue may not fit in one page.
        var sheet = await QueueAsync(manager, $"?incidentId={incident.IncidentId}");
        Assert.Equal(receipt.AccessRecordId, Assert.Single(sheet.Items).AccessRecordId);
        foreach (var suffix in new[] { "?page=0", "?page=2147483647", "?pageSize=101", "?status=Invalid" })
            Assert.Equal(HttpStatusCode.BadRequest, (await manager.GetAsync("/paper-reconciliation/imports" + suffix, Ct)).StatusCode);
        Assert.NotEqual(firstId, otherId);
    }
    [Fact]
    public async Task ConcurrentExactImportsCreateOneAccessAndOneAudit()
    {
        using var manager = factory.CreateClient();
        await LoginAsync(manager, ProfileNames.TransportationDepartment);
        var incident = await IncidentAsync(manager);
        using var client = factory.CreateClient();
        await LoginAsync(client, ProfileNames.Doorman);
        var request = Request(incident.IncidentId, true);
        var receipts = await Task.WhenAll(Enumerable.Range(0, 3).Select(_ => ImportAsync(client, request)));
        Assert.All(receipts, r => Assert.Equal(receipts[0], r));
        using var scope = factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<ControleAcessoVeiculosDbContext>();
        Assert.Equal(1, await db.ReconciliacoesContingencia.CountAsync(x => x.IncidenteId == incident.IncidentId, Ct));
    }
    [Fact]
    public async Task ConcurrentDifferentIntentionsForOneLineHaveOneWinner()
    {
        using var manager = factory.CreateClient();
        await LoginAsync(manager, ProfileNames.TransportationDepartment);
        var incident = await IncidentAsync(manager);
        using var client = factory.CreateClient();
        await LoginAsync(client, ProfileNames.Doorman);
        var request = Request(incident.IncidentId, true);
        var responses = await Task.WhenAll(client.PostAsJsonAsync("/paper-reconciliation/imports", request, Ct),
            client.PostAsJsonAsync("/paper-reconciliation/imports", request with { RequestKey = Guid.NewGuid() }, Ct));
        Assert.Single(responses, x => x.StatusCode == HttpStatusCode.OK);
        Assert.Single(responses, x => x.StatusCode == HttpStatusCode.Conflict);
    }
    [Fact]
    public async Task IncidentIntentIsIdempotentAndCannotChangePeriod()
    {
        using var manager = factory.CreateClient();
        await LoginAsync(manager, ProfileNames.TransportationDepartment);
        var now = DateTimeOffset.UtcNow;
        var command = new PaperIncidentRequest(Guid.NewGuid(), "Folha fictícia " + Guid.NewGuid().ToString("N"),
            now.AddHours(-3).ToString("O"), now.AddHours(-1).ToString("O"));
        var a = await manager.PostAsJsonAsync("/paper-reconciliation/incidents", command, Ct);
        var b = await manager.PostAsJsonAsync("/paper-reconciliation/incidents", command, Ct);
        Assert.Equal(HttpStatusCode.OK, a.StatusCode);
        Assert.Equal(HttpStatusCode.OK, b.StatusCode);
        Assert.Equal(await a.Content.ReadFromJsonAsync<PaperIncidentRecord>(Ct), await b.Content.ReadFromJsonAsync<PaperIncidentRecord>(Ct));
        Assert.Equal(HttpStatusCode.Conflict, (await manager.PostAsJsonAsync("/paper-reconciliation/incidents", command with { PaperReference = "Outra folha fictícia" }, Ct)).StatusCode);
    }
    [Fact]
    public async Task InvalidTimesAndMissingIncidentsCannotProduceAccess()
    {
        using var client = factory.CreateClient();
        await LoginAsync(client, ProfileNames.Doorman);
        var request = Request(Guid.NewGuid(), true);
        Assert.Equal(HttpStatusCode.NotFound, (await client.PostAsJsonAsync("/paper-reconciliation/imports", request, Ct)).StatusCode);
        foreach (var time in new[] { "2026-01-01T10:00:00", "14/11/2026 10:00:00-03:00", "", "invalid" })
            Assert.Equal(HttpStatusCode.BadRequest, (await client.PostAsJsonAsync("/paper-reconciliation/imports", request with { ObservedEntryAt = time }, Ct)).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await client.PostAsJsonAsync("/paper-reconciliation/imports", request with { PaperAuthorReference = "Bad\0Author" }, Ct)).StatusCode);
        using var manager = factory.CreateClient();
        await LoginAsync(manager, ProfileNames.TransportationDepartment);
        var incident = await IncidentAsync(manager);
        Assert.Equal(HttpStatusCode.Conflict, (await client.PostAsJsonAsync("/paper-reconciliation/imports", request with { IncidentId = incident.IncidentId, ObservedEntryAt = DateTimeOffset.UtcNow.AddDays(-3).ToString("O") }, Ct)).StatusCode);
    }
    [Fact]
    public async Task AnonymousAndOperatorsCannotRegisterIncidents()
    {
        using var anonymous = factory.CreateClient();
        Assert.Equal(HttpStatusCode.Unauthorized, (await anonymous.GetAsync("/paper-reconciliation/incidents", Ct)).StatusCode);
        using var client = factory.CreateClient();
        await LoginAsync(client, ProfileNames.Doorman);
        var command = new PaperIncidentRequest(Guid.NewGuid(), "Folha fictícia", DateTimeOffset.UtcNow.AddHours(-3).ToString("O"), DateTimeOffset.UtcNow.AddHours(-1).ToString("O"));
        Assert.Equal(HttpStatusCode.Forbidden, (await client.PostAsJsonAsync("/paper-reconciliation/incidents", command, Ct)).StatusCode);
    }
    [Fact]
    public async Task FailedPaperAuditRollsBackAccessProvenanceAndNewPerson()
    {
        using var manager = factory.CreateClient();
        await LoginAsync(manager, ProfileNames.TransportationDepartment);
        var incident = await IncidentAsync(manager);
        using var client = factory.CreateClient();
        var actor = await LoginAsync(client, ProfileNames.Doorman);
        var request = Request(incident.IncidentId, true);
        using var scope = factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<ControleAcessoVeiculosDbContext>();
        var options = new DbContextOptionsBuilder<ControleAcessoVeiculosDbContext>()
            .UseNpgsql(db.Database.GetConnectionString()).AddInterceptors(new RejectPaperAudit()).Options;
        await using (var failing = new ControleAcessoVeiculosDbContext(options))
        {
            var zone = scope.ServiceProvider.GetRequiredService<TimeZoneInfo>();
            var store = new PaperReconciliationStore(failing, new VehicleAccessStore(failing, zone));
            var service = new PaperReconciliationService(store, TimeProvider.System);
            var command = new ImportPaperAccessCommand(request.RequestKey, request.IncidentId, request.LineNumber,
                request.PaperAuthorReference, DateTimeOffset.Parse(request.ObservedEntryAt),
                DateTimeOffset.Parse(request.ObservedExitAt!), request.Justification, request.Entry);
            await Assert.ThrowsAsync<InvalidOperationException>(() => service.ImportAsync(command, actor, ProfileNames.Doorman, Ct));
        }
        Assert.False(await db.Pessoas.AnyAsync(x => x.Nome == request.Entry.DriverName, Ct));
        Assert.False(await db.Veiculos.AnyAsync(x => x.Placa == request.Entry.Plate, Ct));
        Assert.False(await db.ReconciliacoesContingencia.AnyAsync(x => x.IncidenteId == incident.IncidentId, Ct));
    }
    [Fact]
    public async Task OrdinaryEntryKeepsServerTimeAndAuthenticatedAuthor()
    {
        using var client = factory.CreateClient();
        var actor = await LoginAsync(client, ProfileNames.Doorman);
        var source = Request(Guid.NewGuid(), false).Entry;
        var before = DateTime.UtcNow.AddSeconds(-1);
        var response = await client.PostAsJsonAsync("/access-records/entries", new
        {
            source.DriverName,
            source.Plate,
            source.Objective,
            source.CategoryName,
            entryAtUtc = DateTime.UtcNow.AddDays(-10),
            observedEntryAt = DateTime.UtcNow.AddDays(-10),
            createdById = 999999
        }, Ct);
        Assert.Equal(HttpStatusCode.Created, response.StatusCode);
        var record = (await response.Content.ReadFromJsonAsync<VehicleAccessRecord>(Ct))!;
        Assert.True(record.EntryAtUtc >= before);
        Assert.Equal(actor, record.CreatedById);
        Assert.Null(record.PaperReviewStatus);
    }

    [Fact]
    public async Task PostgreSqlConstraintRejectsSelfApprovalOutsideTheDomain()
    {
        using var manager = factory.CreateClient();
        await LoginAsync(manager, ProfileNames.TransportationDepartment);
        var incident = await IncidentAsync(manager);
        using var client = factory.CreateClient();
        var actor = await LoginAsync(client, ProfileNames.Doorman);
        var receipt = await ImportAsync(client, Request(incident.IncidentId, true));
        using var scope = factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<ControleAcessoVeiculosDbContext>();
        var error = await Assert.ThrowsAsync<Npgsql.PostgresException>(() => db.Database.ExecuteSqlAsync(
            $"UPDATE dbo.reconciliacoes_contingencia SET status = 'Conferida', conferido_por_id = {actor}, conferido_em_utc = {DateTime.UtcNow}, motivo_conferencia = {Reason} WHERE registro_acesso_id = {receipt.AccessRecordId}", Ct));
        Assert.Equal(Npgsql.PostgresErrorCodes.CheckViolation, error.SqlState);
        Assert.Equal(StatusConferenciaContingencia.Pendente, (await db.ReconciliacoesContingencia.SingleAsync(x => x.RegistroAcessoId == receipt.AccessRecordId, Ct)).Status);
    }

    [Fact]
    public async Task EventQuotaUsesObservedTimeAndExactReplayDoesNotConsumeAgain()
    {
        using var manager = factory.CreateClient();
        var owner = await LoginAsync(manager, ProfileNames.TransportationDepartment);
        var incident = await IncidentAsync(manager);
        using var client = factory.CreateClient();
        await LoginAsync(client, ProfileNames.Doorman);
        var request = Request(incident.IncidentId, true);
        int eventId;
        using (var scope = factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<ControleAcessoVeiculosDbContext>();
            var entry = DateTimeOffset.Parse(request.ObservedEntryAt).UtcDateTime;
            var authorization = new EventoAcesso("Evento fictício de papel", "Responsável fictício", null,
                entry.AddMinutes(-5), entry.AddMinutes(5), "Área fictícia", false,
                LocalEstacionamentoEvento.Interno, null, owner, DateTime.UtcNow);
            db.EventosAcesso.Add(authorization);
            await db.SaveChangesAsync(Ct);
            db.AutorizacoesVeiculosEventos.Add(new AutorizacaoVeiculoEvento(authorization.Id, "AUTOMÓVEL", 1));
            await db.SaveChangesAsync(Ct);
            eventId = authorization.Id;
        }
        request = request with { Entry = request.Entry with { EventAuthorizationId = eventId } };
        var first = await ImportAsync(client, request);
        Assert.Equal(first, await ImportAsync(client, request));
        var another = request with
        {
            RequestKey = Guid.NewGuid(),
            LineNumber = 2,
            Entry = request.Entry with { Plate = TestPlate.From(Guid.NewGuid().ToString("N")) }
        };
        var response = await client.PostAsJsonAsync("/paper-reconciliation/imports", another, Ct);
        Assert.Equal(HttpStatusCode.Conflict, response.StatusCode);
        Assert.Contains("EventQuotaExceeded", await response.Content.ReadAsStringAsync(Ct));
    }

    [Fact]
    public async Task EventSlotIsReusedByConsecutivePaperStays()
    {
        var paper = await StartEventPaperAsync(quantity: 1);
        using var client = paper.Client;
        var plate = TestPlate.From(Guid.NewGuid().ToString("N"));

        await ImportAsync(client, paper.Stay(1, -170, -150, plate));
        await ImportAsync(client, paper.Stay(2, -150, -130, plate));
        await AssertQuotaExceededAsync(client, paper.Stay(3, -160, -140));
    }

    [Fact]
    public async Task EventQuotaUsesMaximumSimultaneousOccupancyOfThePaperInterval()
    {
        var paper = await StartEventPaperAsync(quantity: 2);
        using var client = paper.Client;

        await ImportAsync(client, paper.Stay(1, -170, -150));
        await ImportAsync(client, paper.Stay(2, -140, -120));
        // Overlaps both stays above, but never more than one of them at a time.
        await ImportAsync(client, paper.Stay(3, -175, -115));
        await AssertQuotaExceededAsync(client, paper.Stay(4, -145, -135));
        await ImportAsync(client, paper.Stay(4, -150, -140));
    }

    [Fact]
    public async Task ExceptionalClosureWithoutObservedExitOccupiesPaperSlotUntilRegularization()
    {
        var paper = await StartEventPaperAsync(quantity: 1);
        using var client = paper.Client;
        var open = await ImportAsync(client, paper.Stay(1, -170, null));
        using (var scope = factory.Services.CreateScope())
        {
            var store = scope.ServiceProvider.GetRequiredService<IVehicleAccessStore>();
            var closed = await store.TryCloseExceptionallyAsync(open.AccessRecordId,
                new(MotivoEncerramentoExcepcional.RegistroDeSaidaOmitido, "Saída fictícia confirmada depois.", null),
                paper.ActorId, paper.At(-140).UtcDateTime, Ct);
            Assert.Equal(CloseVehicleAccessStatus.Success, closed.Status);
        }

        await AssertQuotaExceededAsync(client, paper.Stay(2, -150, -130));
        await ImportAsync(client, paper.Stay(2, -140, -130));
    }

    [Fact]
    public async Task OpenPaperStayOccupiesTheEventSlotForLaterAndCurrentEntries()
    {
        var paper = await StartEventPaperAsync(quantity: 1);
        using var client = paper.Client;
        await ImportAsync(client, paper.Stay(1, -130, -120));
        await AssertQuotaExceededAsync(client, paper.Stay(2, -150, null));
        var open = await ImportAsync(client, paper.Stay(2, -120, null));

        var current = paper.Stay(3, -100, null).Entry;
        Assert.Equal(HttpStatusCode.Conflict,
            (await client.PostAsJsonAsync("/access-records/entries", current, Ct)).StatusCode);
        Assert.Equal(HttpStatusCode.OK,
            (await client.PostAsync($"/access-records/{open.AccessRecordId}/exit", null, Ct)).StatusCode);
        Assert.Equal(HttpStatusCode.Created,
            (await client.PostAsJsonAsync("/access-records/entries", current, Ct)).StatusCode);
    }

    private static async Task AssertQuotaExceededAsync(HttpClient client, PaperImportRequest request)
    {
        var response = await client.PostAsJsonAsync("/paper-reconciliation/imports", request, Ct);
        Assert.Equal(HttpStatusCode.Conflict, response.StatusCode);
        Assert.Contains("EventQuotaExceeded", await response.Content.ReadAsStringAsync(Ct));
    }

    private async Task<EventPaper> StartEventPaperAsync(int quantity)
    {
        using var manager = factory.CreateClient();
        var owner = await LoginAsync(manager, ProfileNames.TransportationDepartment);
        var incident = await IncidentAsync(manager);
        var now = DateTimeOffset.UtcNow;
        using var scope = factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<ControleAcessoVeiculosDbContext>();
        var authorization = new EventoAcesso("Evento fictício de papel", "Responsável fictício", null,
            now.UtcDateTime.AddHours(-4), now.UtcDateTime.AddHours(4), "Área fictícia", false,
            LocalEstacionamentoEvento.Interno, null, owner, DateTime.UtcNow);
        db.EventosAcesso.Add(authorization);
        await db.SaveChangesAsync(Ct);
        db.AutorizacoesVeiculosEventos.Add(new AutorizacaoVeiculoEvento(authorization.Id, "AUTOMÓVEL", quantity));
        await db.SaveChangesAsync(Ct);
        var client = factory.CreateClient();
        var actor = await LoginAsync(client, ProfileNames.Doorman);
        return new(client, actor, incident.IncidentId, authorization.Id, now);
    }

    private sealed record EventPaper(HttpClient Client, int ActorId, Guid IncidentId, int EventId, DateTimeOffset Now)
    {
        public DateTimeOffset At(int minutes) => Now.AddMinutes(minutes);

        public PaperImportRequest Stay(int line, int entryMinutes, int? exitMinutes, string? plate = null)
        {
            var request = Request(IncidentId, closed: false);
            return request with
            {
                LineNumber = line,
                ObservedEntryAt = At(entryMinutes).ToString("O"),
                ObservedExitAt = exitMinutes is { } exit ? At(exit).ToString("O") : null,
                Entry = request.Entry with { EventAuthorizationId = EventId, Plate = plate ?? request.Entry.Plate }
            };
        }
    }

    [Fact]
    public async Task ManagerCannotApproveTheirOwnImportedRow()
    {
        using var client = factory.CreateClient();
        await LoginAsync(client, ProfileNames.TransportationDepartment);
        var incident = await IncidentAsync(client);
        var receipt = await ImportAsync(client, Request(incident.IncidentId, true));
        var response = await client.PostAsJsonAsync($"/paper-reconciliation/imports/{receipt.AccessRecordId}/review",
            new { accept = true, reason = Reason }, Ct);
        Assert.Equal(HttpStatusCode.Forbidden, response.StatusCode);
        Assert.Contains("\"code\":\"paper_self_review\"", await response.Content.ReadAsStringAsync(Ct));
        using var scope = factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<ControleAcessoVeiculosDbContext>();
        Assert.Equal(StatusConferenciaContingencia.Pendente,
            (await db.ReconciliacoesContingencia.SingleAsync(x => x.RegistroAcessoId == receipt.AccessRecordId, Ct)).Status);
    }

    [Theory]
    [InlineData(ProfileNames.Doorman, false)]
    [InlineData(ProfileNames.SecurityGuard, false)]
    [InlineData(ProfileNames.TransportationDepartment, true)]
    [InlineData(ProfileNames.Administrator, true)]
    public async Task QueueShowsTheWholeTypedLineAndNamesByProfile(string profile, bool seesReviewer)
    {
        using var manager = factory.CreateClient();
        var reviewerId = await LoginAsync(manager, ProfileNames.TransportationDepartment);
        var incident = await IncidentAsync(manager);
        using var client = factory.CreateClient();
        var typistId = await LoginAsync(client, TypistOf(profile));
        var request = Request(incident.IncidentId, true);
        int eventId;
        string typist, reviewer;
        using (var scope = factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<ControleAcessoVeiculosDbContext>();
            var entry = DateTimeOffset.Parse(request.ObservedEntryAt).UtcDateTime;
            var authorization = new EventoAcesso("Feira fictícia", "Responsável fictício", null,
                entry.AddHours(-1), entry.AddHours(1), "Área fictícia", false,
                LocalEstacionamentoEvento.Interno, null, reviewerId, DateTime.UtcNow);
            db.EventosAcesso.Add(authorization);
            await db.SaveChangesAsync(Ct);
            db.AutorizacoesVeiculosEventos.Add(new AutorizacaoVeiculoEvento(authorization.Id, "AUTOMÓVEL", 1));
            await db.SaveChangesAsync(Ct);
            eventId = authorization.Id;
            typist = await PersonNameAsync(db, typistId);
            reviewer = await PersonNameAsync(db, reviewerId);
        }
        const string document = "FICT-1096-";
        var number = document + Guid.NewGuid().ToString("N")[..6];
        request = request with
        {
            Entry = request.Entry with
            {
                Objective = "Entrega fictícia",
                Observation = "Carga fictícia no porta-malas.",
                EventAuthorizationId = eventId,
                DocumentType = "RG",
                DocumentNumber = number
            }
        };
        var receipt = await ImportAsync(client, request);
        Assert.Equal(HttpStatusCode.OK, (await manager.PostAsJsonAsync(
            $"/paper-reconciliation/imports/{receipt.AccessRecordId}/review", new { accept = true, reason = Reason }, Ct)).StatusCode);

        if (profile == ProfileNames.Administrator) await LoginAsync(client, profile);
        var body = await client.GetStringAsync($"/paper-reconciliation/imports?incidentId={incident.IncidentId}", Ct);
        Assert.DoesNotContain(document, body);
        Assert.DoesNotContain("document", body, StringComparison.OrdinalIgnoreCase);
        var item = Assert.Single((await QueueAsync(client, $"?incidentId={incident.IncidentId}")).Items);
        Assert.Equal(incident.PaperReference, item.PaperReference);
        Assert.Equal("Visitante", item.CategoryName);
        Assert.Equal("Entrega fictícia", item.Objective);
        Assert.Equal("Automóvel", item.VehicleType);
        Assert.Equal("Carga fictícia no porta-malas.", item.Observation);
        Assert.Equal("Feira fictícia", item.EventAuthorizationName);
        Assert.Equal(typist, item.ImportedByName);
        Assert.Equal(seesReviewer ? reviewer : null, item.ReviewedByName);
        Assert.Empty(item.CorrectedFields);
    }

    [Theory]
    [InlineData(ProfileNames.Doorman, 1)]
    [InlineData(ProfileNames.SecurityGuard, 1)]
    [InlineData(ProfileNames.TransportationDepartment, 3)]
    [InlineData(ProfileNames.Administrator, 3)]
    public async Task SheetFilterFollowsTheLinesAndNeverWidensTheProfile(string profile, int expected)
    {
        using var manager = factory.CreateClient();
        await LoginAsync(manager, ProfileNames.TransportationDepartment);
        var incident = await IncidentAsync(manager);
        var untouched = await IncidentAsync(manager);
        using var other = factory.CreateClient();
        await LoginAsync(other, ProfileNames.Doorman);
        using var reader = factory.CreateClient();
        await LoginAsync(reader, TypistOf(profile));
        await ImportAsync(other, Request(incident.IncidentId, true) with { LineNumber = 7 });
        await ImportAsync(reader, Request(incident.IncidentId, true) with { LineNumber = 4 });
        await ImportAsync(other, Request(incident.IncidentId, true) with { LineNumber = 2 });
        if (profile == ProfileNames.Administrator) await LoginAsync(reader, profile);

        var page = await QueueAsync(reader, $"?incidentId={incident.IncidentId}&status=Pendente");
        Assert.Equal(expected, page.TotalCount);
        Assert.Equal(expected == 1 ? [4] : [2, 4, 7], page.Items.Select(x => x.LineNumber));
        if (expected == 3)
        {
            var second = await QueueAsync(reader, $"?incidentId={incident.IncidentId}&page=2&pageSize=2");
            Assert.Equal(7, Assert.Single(second.Items).LineNumber);
        }
        Assert.Empty((await QueueAsync(reader, $"?incidentId={untouched.IncidentId}")).Items);
        Assert.Equal(HttpStatusCode.BadRequest,
            (await reader.GetAsync("/paper-reconciliation/imports?incidentId=invalid", Ct)).StatusCode);

        // The next number depends on the whole sheet, also for who sees only the own lines.
        Assert.Equal(7, (await SheetAsync(reader, incident.IncidentId)).LastLineNumber);
        Assert.Null((await SheetAsync(reader, untouched.IncidentId)).LastLineNumber);
        var replay = await manager.PostAsJsonAsync("/paper-reconciliation/incidents", new PaperIncidentRequest(
            incident.IncidentId, incident.PaperReference, incident.StartedAtUtc.ToString("O"), incident.EndedAtUtc.ToString("O")), Ct);
        Assert.Equal(7, (await replay.Content.ReadFromJsonAsync<PaperIncidentRecord>(Ct))!.LastLineNumber);
    }

    [Theory]
    [InlineData(false)]
    [InlineData(true)]
    public async Task QueueNamesTheFieldsCorrectedAfterTyping(bool byRequest)
    {
        using var manager = factory.CreateClient();
        var approver = await LoginAsync(manager, ProfileNames.TransportationDepartment);
        var incident = await IncidentAsync(manager);
        using var client = factory.CreateClient();
        var typist = await LoginAsync(client, ProfileNames.Doorman);
        var receipt = await ImportAsync(client, Request(incident.IncidentId, true));
        await ImportAsync(client, Request(incident.IncidentId, true) with { LineNumber = 2 });
        using (var scope = factory.Services.CreateScope())
        {
            if (byRequest)
            {
                var db = scope.ServiceProvider.GetRequiredService<ControleAcessoVeiculosDbContext>();
                var access = await db.RegistrosAcesso.SingleAsync(x => x.Id == receipt.AccessRecordId, Ct);
                var original = new ValoresDescritivosAcesso(access.CategoriaAcessoId, access.Objetivo, access.Observacao);
                var proposed = new ValoresDescritivosAcesso(access.CategoriaAcessoId, "Objetivo fictício corrigido", "Nota fictícia nova");
                var correction = new SolicitacaoCorrecaoAcesso(Guid.NewGuid(), access.Id, typist, original, proposed,
                    "Correção fictícia do objetivo.", DateTime.UtcNow);
                correction.Aprovar(approver, "Correção fictícia confirmada.", DateTime.UtcNow, original);
                access.CorrigirDados(access.CategoriaAcessoId, proposed.Objetivo, proposed.Observacao, approver, DateTime.UtcNow);
                db.SolicitacoesCorrecaoAcesso.Add(correction);
                await db.SaveChangesAsync(Ct);
            }
            else
            {
                var store = scope.ServiceProvider.GetRequiredService<IVehicleAccessStore>();
                var result = await store.TryCorrectAsync(receipt.AccessRecordId, new("Objetivo fictício corrigido",
                    "Visitante", "Nota fictícia nova", "Correção fictícia do objetivo."), approver, DateTime.UtcNow, Ct);
                Assert.Equal(VehicleAccessCorrectionStoreStatus.Success, result.Status);
            }
        }

        var items = (await QueueAsync(manager, $"?incidentId={incident.IncidentId}")).Items;
        Assert.Equal("Objetivo fictício corrigido", items[0].Objective);
        Assert.Equal(["objective", "observation"], items[0].CorrectedFields);
        Assert.Empty(items[1].CorrectedFields);
    }

    [Theory]
    [InlineData(ProfileNames.Doorman)]
    [InlineData(ProfileNames.SecurityGuard)]
    [InlineData(ProfileNames.TransportationDepartment)]
    [InlineData(ProfileNames.Administrator)]
    public async Task QueueShowsTheTypedVehicleTypeBesideTheStoredOne(string profile)
    {
        using var manager = factory.CreateClient();
        await LoginAsync(manager, ProfileNames.TransportationDepartment);
        var incident = await IncidentAsync(manager);
        using var client = factory.CreateClient();
        await LoginAsync(client, TypistOf(profile));
        var request = Request(incident.IncidentId, true);
        await AddVehicleAsync(request.Entry.Plate, "Caminhonete", institutional: false);

        await ImportAsync(client, WithType(request, "  Automóvel "));

        if (profile == ProfileNames.Administrator) await LoginAsync(client, profile);
        var item = Assert.Single((await QueueAsync(client, $"?incidentId={incident.IncidentId}")).Items);
        Assert.Equal("Automóvel", item.PaperVehicleType);
        Assert.Equal("Caminhonete", item.VehicleType);
        // Only the correction with a reason changes the register.
        Assert.Equal("Caminhonete", await StoredTypeAsync(request.Entry.Plate));
    }

    [Theory]
    [InlineData(null, false, null, null)]
    [InlineData("   ", false, null, null)]
    [InlineData("Van", false, "Van", "Van")]
    // The gatehouse never fills the fleet catalog.
    [InlineData("Van", true, "Van", null)]
    public async Task TypedVehicleTypeIsKeptEvenWhenTheRegisterHasNone(
        string? typed, bool institutional, string? kept, string? registered)
    {
        using var manager = factory.CreateClient();
        await LoginAsync(manager, ProfileNames.TransportationDepartment);
        var incident = await IncidentAsync(manager);
        using var client = factory.CreateClient();
        await LoginAsync(client, ProfileNames.Doorman);
        var request = WithType(Request(incident.IncidentId, true), typed);
        await AddVehicleAsync(request.Entry.Plate, null, institutional);

        await ImportAsync(client, request);

        var item = Assert.Single((await QueueAsync(manager, $"?incidentId={incident.IncidentId}")).Items);
        Assert.Equal(kept, item.PaperVehicleType);
        Assert.Equal(registered, item.VehicleType);
    }

    [Fact]
    public async Task TypedVehicleTypeBelongsToTheIntentionAndIsLimited()
    {
        using var manager = factory.CreateClient();
        await LoginAsync(manager, ProfileNames.TransportationDepartment);
        var incident = await IncidentAsync(manager);
        using var client = factory.CreateClient();
        await LoginAsync(client, ProfileNames.Doorman);
        var request = Request(incident.IncidentId, true);
        Assert.Equal(HttpStatusCode.BadRequest, (await client.PostAsJsonAsync("/paper-reconciliation/imports",
            WithType(request, new string('x', 51)), Ct)).StatusCode);
        var first = await ImportAsync(client, request);
        Assert.Equal(first, await ImportAsync(client, WithType(request, " Automóvel  ")));

        foreach (var other in new[] { "Van", null })
        {
            var changed = await client.PostAsJsonAsync("/paper-reconciliation/imports", WithType(request, other), Ct);
            Assert.Equal(HttpStatusCode.Conflict, changed.StatusCode);
            Assert.Contains("paper_request_changed", await changed.Content.ReadAsStringAsync(Ct));
        }
        Assert.Equal("Automóvel",
            Assert.Single((await QueueAsync(manager, $"?incidentId={incident.IncidentId}")).Items).PaperVehicleType);
    }

    [Fact]
    public async Task LineTypedBeforeTheColumnAnswersTheSameRetryAndStaysWithoutTypedType()
    {
        using var manager = factory.CreateClient();
        await LoginAsync(manager, ProfileNames.TransportationDepartment);
        var incident = await IncidentAsync(manager);
        using var client = factory.CreateClient();
        await LoginAsync(client, ProfileNames.Doorman);
        var request = Request(incident.IncidentId, true);
        var first = await ImportAsync(client, request);
        using (var scope = factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<ControleAcessoVeiculosDbContext>();
            var line = await db.ReconciliacoesContingencia.AsNoTracking()
                .SingleAsync(x => x.RegistroAcessoId == first.AccessRecordId, Ct);
            // Written out on purpose: stored lines keep the signature of exactly these fields, in this order.
            var signed = System.Text.Json.JsonSerializer.SerializeToUtf8Bytes(new
            {
                request.RequestKey,
                request.IncidentId,
                request.LineNumber,
                request.PaperAuthorReference,
                ObservedEntryAtUtc = line.EntradaObservadaUtc,
                ObservedExitAtUtc = line.SaidaObservadaNoPapelUtc,
                request.Justification,
                Entry = new
                {
                    request.Entry.DriverName,
                    request.Entry.Plate,
                    request.Entry.Objective,
                    request.Entry.CategoryName,
                    DocumentType = (string?)null,
                    DocumentNumber = (string?)null,
                    request.Entry.VehicleType,
                    Brand = (string?)null,
                    Model = (string?)null,
                    Color = (string?)null,
                    Year = (int?)null,
                    Observation = (string?)null,
                    EventAuthorizationId = (int?)null,
                    VehicleId = (int?)null,
                    PersonId = (int?)null
                }
            });
            Assert.Equal(Convert.ToHexStringLower(System.Security.Cryptography.SHA256.HashData(signed)), line.AssinaturaIntencao);
            await db.Database.ExecuteSqlAsync(
                $"UPDATE dbo.reconciliacoes_contingencia SET tipo_veiculo_papel = NULL WHERE registro_acesso_id = {first.AccessRecordId}", Ct);
        }

        Assert.Equal(first, await ImportAsync(client, request));

        var item = Assert.Single((await QueueAsync(manager, $"?incidentId={incident.IncidentId}")).Items);
        Assert.Null(item.PaperVehicleType);
        Assert.Equal("Automóvel", item.VehicleType);
        Assert.Equal(HttpStatusCode.OK, (await manager.PostAsJsonAsync(
            $"/paper-reconciliation/imports/{first.AccessRecordId}/review", new { accept = true, reason = Reason }, Ct)).StatusCode);
    }

    private static PaperImportRequest WithType(PaperImportRequest request, string? vehicleType) =>
        request with { Entry = request.Entry with { VehicleType = vehicleType } };

    private async Task AddVehicleAsync(string plate, string? type, bool institutional)
    {
        using var scope = factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<ControleAcessoVeiculosDbContext>();
        db.Veiculos.Add(new Veiculo(plate, type, null, institutional));
        await db.SaveChangesAsync(Ct);
    }

    private async Task<string?> StoredTypeAsync(string plate)
    {
        using var scope = factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<ControleAcessoVeiculosDbContext>();
        return await db.Veiculos.Where(x => x.Placa == plate).Select(x => x.Tipo).SingleAsync(Ct);
    }

    // Administrador only reads the queue, so the gatehouse types the line for that case.
    private static string TypistOf(string profile) =>
        profile == ProfileNames.Administrator ? ProfileNames.Doorman : profile;

    private static Task<string> PersonNameAsync(ControleAcessoVeiculosDbContext db, int userId) =>
        (from user in db.Usuarios
         join person in db.Pessoas on user.PessoaId equals person.Id
         where user.Id == userId
         select person.Nome).SingleAsync(Ct);

    private static async Task<PaperReconciliationPage> QueueAsync(HttpClient client, string query) =>
        (await client.GetFromJsonAsync<PaperReconciliationPage>("/paper-reconciliation/imports" + query, Ct))!;

    [Theory]
    [InlineData(ProfileNames.Doorman)]
    [InlineData(ProfileNames.SecurityGuard)]
    [InlineData(ProfileNames.TransportationDepartment)]
    public async Task AuthorsAreTheActiveGatehousePeopleWithoutAccountData(string profile)
    {
        var suffix = Guid.NewGuid().ToString("N")[..8];
        async Task AddAsync(string name, string role, bool activeAccount = true, bool activePerson = true)
        {
            using var account = factory.CreateClient();
            var id = await LoginAsync(account, role);
            using var scope = factory.Services.CreateScope();
            var db = scope.ServiceProvider.GetRequiredService<ControleAcessoVeiculosDbContext>();
            await db.Database.ExecuteSqlAsync(
                $"UPDATE dbo.pessoas SET nome = {name + " " + suffix}, ativo = {activePerson} WHERE id = (SELECT pessoa_id FROM dbo.usuarios WHERE id = {id})", Ct);
            await db.Database.ExecuteSqlAsync($"UPDATE dbo.usuarios SET ativo = {activeAccount} WHERE id = {id}", Ct);
        }

        await AddAsync("Bruno Fictício", ProfileNames.Doorman);
        await AddAsync("Álvaro Fictício", ProfileNames.SecurityGuard);
        await AddAsync("Desligado Fictício", ProfileNames.Doorman, activeAccount: false);
        await AddAsync("Inativo Fictício", ProfileNames.Doorman, activePerson: false);
        await AddAsync("Transporte Fictício", ProfileNames.TransportationDepartment);
        await AddAsync("Administrador Fictício", ProfileNames.Administrator);
        using var client = factory.CreateClient();
        await LoginAsync(client, profile);

        var response = await client.GetAsync("/paper-reconciliation/authors", Ct);

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        Assert.Contains("no-store", response.Headers.CacheControl!.ToString());
        var authors = (await response.Content.ReadFromJsonAsync<JsonElement>(Ct)).EnumerateArray().ToList();
        Assert.All(authors, author => Assert.Equal(["name", "profile"], author.EnumerateObject().Select(x => x.Name)));
        Assert.Equal(
            [("Álvaro Fictício " + suffix, ProfileNames.SecurityGuard), ("Bruno Fictício " + suffix, ProfileNames.Doorman)],
            authors.Select(x => (Name: x.GetProperty("name").GetString()!, Profile: x.GetProperty("profile").GetString()!))
                .Where(x => x.Name.EndsWith(suffix, StringComparison.Ordinal)));
    }

    [Fact]
    public async Task ConcurrentOppositeReviewsPreserveOneDecision()
    {
        using var manager = factory.CreateClient();
        await LoginAsync(manager, ProfileNames.TransportationDepartment);
        var incident = await IncidentAsync(manager);
        using var client = factory.CreateClient();
        await LoginAsync(client, ProfileNames.Doorman);
        var receipt = await ImportAsync(client, Request(incident.IncidentId, true));
        var uri = $"/paper-reconciliation/imports/{receipt.AccessRecordId}/review";
        var responses = await Task.WhenAll(manager.PostAsJsonAsync(uri, new { accept = true, reason = Reason }, Ct),
            manager.PostAsJsonAsync(uri, new { accept = false, reason = Reason }, Ct));
        Assert.Single(responses, x => x.StatusCode == HttpStatusCode.OK);
        Assert.Single(responses, x => x.StatusCode == HttpStatusCode.Conflict);
        using var scope = factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<ControleAcessoVeiculosDbContext>();
        Assert.Equal(1, await db.Auditorias.CountAsync(x => x.Entidade == nameof(ReconciliacaoContingencia) && x.RegistroId == receipt.AccessRecordId && x.Detalhes == "paper_reviewed", Ct));
    }
    [Fact]
    public async Task FailedReviewAuditPreservesPendingState()
    {
        using var manager = factory.CreateClient();
        var reviewer = await LoginAsync(manager, ProfileNames.TransportationDepartment);
        var incident = await IncidentAsync(manager);
        using var client = factory.CreateClient();
        await LoginAsync(client, ProfileNames.Doorman);
        var receipt = await ImportAsync(client, Request(incident.IncidentId, true));
        using var scope = factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<ControleAcessoVeiculosDbContext>();
        var options = new DbContextOptionsBuilder<ControleAcessoVeiculosDbContext>()
            .UseNpgsql(db.Database.GetConnectionString()).AddInterceptors(new RejectPaperAudit("paper_reviewed")).Options;
        await using (var failing = new ControleAcessoVeiculosDbContext(options))
        {
            var zone = scope.ServiceProvider.GetRequiredService<TimeZoneInfo>();
            var store = new PaperReconciliationStore(failing, new VehicleAccessStore(failing, zone));
            await Assert.ThrowsAsync<InvalidOperationException>(() => store.TryReviewAsync(
                receipt.AccessRecordId, true, Reason, reviewer, DateTime.UtcNow, Ct));
        }
        Assert.Equal(StatusConferenciaContingencia.Pendente, (await db.ReconciliacoesContingencia.SingleAsync(x => x.RegistroAcessoId == receipt.AccessRecordId, Ct)).Status);
    }
    private sealed class PauseAfterFirstSave : SaveChangesInterceptor
    {
        private readonly TaskCompletionSource saved = new(TaskCreationOptions.RunContinuationsAsynchronously);
        private readonly TaskCompletionSource released = new(TaskCreationOptions.RunContinuationsAsynchronously);
        public Task Saved => saved.Task;
        public void Release() => released.TrySetResult();
        public override async ValueTask<int> SavedChangesAsync(SaveChangesCompletedEventData eventData, int result,
            CancellationToken cancellationToken = default)
        {
            saved.TrySetResult();
            await released.Task.WaitAsync(TimeSpan.FromSeconds(20), cancellationToken);
            return result;
        }
    }
    private sealed class RejectPaperAudit(string operation = "paper_imported") : SaveChangesInterceptor
    {
        public override ValueTask<InterceptionResult<int>> SavingChangesAsync(DbContextEventData data,
            InterceptionResult<int> result, CancellationToken cancellationToken = default)
        {
            if (data.Context!.ChangeTracker.Entries<Auditoria>().Any(x =>
                x.State == EntityState.Added && x.Entity.Detalhes == operation))
                throw new InvalidOperationException("Controlled paper audit failure.");
            return ValueTask.FromResult(result);
        }
    }
    private async Task<PaperIncidentRecord> IncidentAsync(HttpClient manager)
    {
        var now = DateTimeOffset.UtcNow;
        var response = await manager.PostAsJsonAsync("/paper-reconciliation/incidents", new PaperIncidentRequest(
            Guid.NewGuid(), "Folha fictícia " + Guid.NewGuid().ToString("N"),
            now.AddHours(-3).ToString("O"), now.AddHours(-1).ToString("O")), Ct);
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        return (await response.Content.ReadFromJsonAsync<PaperIncidentRecord>(Ct))!;
    }
    private static PaperImportRequest Request(Guid incident, bool closed)
    {
        var now = DateTimeOffset.UtcNow;
        return new(Guid.NewGuid(), incident, 1, "Autor da folha fictícia", now.AddHours(-2).ToString("O"),
            closed ? now.AddMinutes(-90).ToString("O") : null, "Transcrição da folha fictícia após indisponibilidade.",
            new RegisterVehicleEntryCommand("Condutor fictício " + Guid.NewGuid().ToString("N"),
                TestPlate.From(Guid.NewGuid().ToString("N")), "Visita fictícia", "Visitante", VehicleType: "Automóvel"));
    }
    /// <summary>The database is shared, so the sheet may not be in the first page.</summary>
    private static async Task<PaperIncidentRecord> SheetAsync(HttpClient client, Guid incidentId)
    {
        for (var page = 1; ; page++)
        {
            var sheets = await client.GetFromJsonAsync<List<PaperIncidentRecord>>(
                $"/paper-reconciliation/incidents?page={page}&pageSize=100", Ct);
            Assert.NotEmpty(sheets!);
            if (sheets!.SingleOrDefault(x => x.IncidentId == incidentId) is { } sheet)
                return sheet;
        }
    }

    private static async Task<PaperReconciliationReceipt> ImportAsync(HttpClient client, PaperImportRequest request)
    {
        var response = await client.PostAsJsonAsync("/paper-reconciliation/imports", request, Ct);
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        Assert.Contains("no-store", response.Headers.CacheControl!.ToString());
        return (await response.Content.ReadFromJsonAsync<PaperReconciliationReceipt>(Ct))!;
    }
    private async Task<int> LoginAsync(HttpClient client, string role)
    {
        using var scope = factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<ControleAcessoVeiculosDbContext>();
        var hash = scope.ServiceProvider.GetRequiredService<IPasswordHashService>();
        var profile = await db.Perfis.SingleOrDefaultAsync(x => x.Nome == role, Ct);
        if (profile is null)
        {
            profile = new Perfil(role);
            db.Perfis.Add(profile);
        }
        var person = new Pessoa("Operador fictício " + Guid.NewGuid().ToString("N"));
        db.Pessoas.Add(person);
        await db.SaveChangesAsync(Ct);
        var email = Guid.NewGuid().ToString("N") + "@example.test";
        var user = new Usuario(email, hash.Hash(Password), person.Id, profile.Id);
        db.Usuarios.Add(user);
        await db.SaveChangesAsync(Ct);
        var response = await client.PostAsJsonAsync("/auth/login", new { email, password = Password }, Ct);
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        var token = (await response.Content.ReadFromJsonAsync<TokenResponse>(Ct))!;
        client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", token.AccessToken);
        return user.Id;
    }
    private sealed record TokenResponse(string AccessToken);
}
