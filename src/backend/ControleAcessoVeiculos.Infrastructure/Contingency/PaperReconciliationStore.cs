using System.Globalization;
using System.Security.Cryptography;
using System.Text.Json;
using ControleAcessoVeiculos.Application.AccessRecords;
using ControleAcessoVeiculos.Application.Authorization;
using ControleAcessoVeiculos.Application.Contingency;
using ControleAcessoVeiculos.Domain.Entities;
using ControleAcessoVeiculos.Domain.Enums;
using ControleAcessoVeiculos.Infrastructure.AccessRecords;
using ControleAcessoVeiculos.Infrastructure.Data;
using Microsoft.EntityFrameworkCore;
using Npgsql;

namespace ControleAcessoVeiculos.Infrastructure.Contingency;

public sealed class PaperReconciliationStore(
    ControleAcessoVeiculosDbContext db, VehicleAccessStore accessStore)
    : IPaperReconciliationStore, IPaperReconciliationCatalog
{
    public async Task<PaperReconciliationResult> TryImportAsync(PaperImportData data,
        int actorUserId, DateTime importedAtUtc, CancellationToken cancellationToken)
    {
        await using var tx = await db.Database.BeginTransactionAsync(cancellationToken);
        var committed = false;
        try
        {
            await LockAsync($"paper/request/{actorUserId}/{data.RequestKey}", cancellationToken);
            await LockAsync($"paper/line/{data.IncidentId}/{data.LineNumber}", cancellationToken);
            // The typed vehicle type was already part of the entry before it had a column. Keep the shape
            // of PaperImportData, or the retry of a stored line would become a different payload.
            var fingerprint = Convert.ToHexStringLower(SHA256.HashData(JsonSerializer.SerializeToUtf8Bytes(data)));
            var previous = await db.ReconciliacoesContingencia.AsNoTracking().SingleOrDefaultAsync(
                x => x.DigitadoPorId == actorUserId && x.ChaveIntencao == data.RequestKey, cancellationToken);
            if (previous is not null)
                return previous.AssinaturaIntencao == fingerprint
                    ? Success(previous) : Conflict("paper_request_changed");
            if (await db.ReconciliacoesContingencia.AnyAsync(
                x => x.IncidenteId == data.IncidentId && x.NumeroLinha == data.LineNumber &&
                    x.Status != StatusConferenciaContingencia.Recusada, cancellationToken))
                return Conflict("paper_line_already_imported");
            var incident = await db.IncidentesContingencia.AsNoTracking().SingleOrDefaultAsync(
                x => x.ChaveIncidente == data.IncidentId, cancellationToken);
            if (incident is null) return new(PaperReconciliationStatus.NotFound, Code: "paper_incident_not_found");
            if (!incident.Contem(data.ObservedEntryAtUtc, data.ObservedExitAtUtc) || incident.FimUtc > importedAtUtc)
                return Conflict("paper_outside_incident");

            // The contract frees the number only after the refused access is closed, whatever its plate.
            if (await (from line in db.ReconciliacoesContingencia
                       join record in db.RegistrosAcesso on line.RegistroAcessoId equals record.Id
                       where line.IncidenteId == data.IncidentId && line.NumeroLinha == data.LineNumber &&
                           record.Status == StatusRegistroAcesso.Aberto
                       select record.Id).AnyAsync(cancellationToken))
                return Conflict("paper_access_overlap");

            // Serialize entries and paper imports for one vehicle; ordinary open-entry uniqueness remains enforced by PostgreSQL.
            var selectedPlate = data.Entry.VehicleId is int vehicleId
                ? await db.Veiculos.Where(x => x.Id == vehicleId).Select(x => x.Placa).SingleOrDefaultAsync(cancellationToken)
                : data.Entry.Plate;
            if (selectedPlate is null) return Conflict("paper_vehicle_unavailable");
            await accessStore.LockVehicleAsync(data.Entry, cancellationToken);
            // The sheet had no exit, but the system may have registered it on the refused line. Another plate
            // is another vehicle, and an exit that came from the paper may be the reason of the refusal.
            var refusedAccessId = data.ObservedExitAtUtc.HasValue ? 0 : await (
                from line in db.ReconciliacoesContingencia
                join record in db.RegistrosAcesso on line.RegistroAcessoId equals record.Id
                join vehicle in db.Veiculos on record.VeiculoId equals vehicle.Id
                where line.IncidenteId == data.IncidentId && line.NumeroLinha == data.LineNumber &&
                    line.Status == StatusConferenciaContingencia.Recusada &&
                    line.SaidaObservadaNoPapelUtc == null && vehicle.Placa == selectedPlate &&
                    // Closed before being typed: that closure came with the refused line, not from the system.
                    (record.DataHoraSaida != null || record.DataHoraRegularizacao == null ||
                        record.DataHoraRegularizacao >= line.DigitadoEmUtc)
                orderby line.DigitadoEmUtc descending
                select record.Id).FirstOrDefaultAsync(cancellationToken);
            // The row lock waits for an exit being registered now, so the overlap below sees the same state.
            var refusedAccess = refusedAccessId == 0 ? null : await db.RegistrosAcesso
                .FromSqlInterpolated($"SELECT * FROM dbo.registros_acesso WHERE id = {refusedAccessId} FOR UPDATE")
                .AsNoTracking().SingleAsync(cancellationToken);
            if (refusedAccess?.Status == StatusRegistroAcesso.Aberto) return Conflict("paper_access_overlap");
            if (refusedAccess?.DataHoraFimPermanencia < data.ObservedEntryAtUtc)
                return Conflict("paper_exit_before_entry");
            var shortened = await ShortenUnrecordedExitAsync(
                selectedPlate, data.ObservedEntryAtUtc, actorUserId, importedAtUtc, cancellationToken);
            var until = data.ObservedExitAtUtc ?? refusedAccess?.DataHoraFimPermanencia ?? DateTime.SpecifyKind(DateTime.MaxValue, DateTimeKind.Utc);
            // The first stay that overlaps the line. One that starts after the entry shows that the vehicle left.
            var firstStay = await (
                from record in db.RegistrosAcesso
                join vehicle in db.Veiculos on record.VeiculoId equals vehicle.Id
                where vehicle.Placa == selectedPlate && record.DataHoraEntrada < until &&
                    ((record.DataHoraSaida ?? record.DataHoraRegularizacao) == null ||
                        (record.DataHoraSaida ?? record.DataHoraRegularizacao) > data.ObservedEntryAtUtc) &&
                    // A closed refused line gives its place to the line typed again.
                    (record.Status == StatusRegistroAcesso.Aberto ||
                        !db.ReconciliacoesContingencia.Any(paper => paper.RegistroAcessoId == record.Id &&
                            paper.Status == StatusConferenciaContingencia.Recusada))
                // An open refused line still holds the vehicle, but the vehicle may never have come back.
                orderby record.DataHoraEntrada, record.Status == StatusRegistroAcesso.Aberto descending
                select new
                {
                    EntryAtUtc = record.DataHoraEntrada,
                    Refused = db.ReconciliacoesContingencia.Any(paper => paper.RegistroAcessoId == record.Id &&
                        paper.Status == StatusConferenciaContingencia.Recusada)
                }).FirstOrDefaultAsync(cancellationToken);
            if (firstStay is not null && (data.ObservedExitAtUtc.HasValue || firstStay.EntryAtUtc <= data.ObservedEntryAtUtc))
                return Conflict("paper_access_overlap");
            // The paper may describe the past, so compare intervals instead of the current state.
            var firstTrip = await (
                from usage in db.UsosVeiculosInstitucionais
                join vehicle in db.Veiculos on usage.VeiculoId equals vehicle.Id
                where vehicle.Placa == selectedPlate && usage.DataHoraSaida < until &&
                    (usage.DataHoraEntrada == null || usage.DataHoraEntrada > data.ObservedEntryAtUtc)
                select (DateTime?)usage.DataHoraSaida).MinAsync(cancellationToken);
            if (firstTrip is not null && (data.ObservedExitAtUtc.HasValue || firstTrip <= data.ObservedEntryAtUtc))
                return Conflict("paper_fleet_usage_overlap");
            var tripComesFirst = firstStay is null || firstTrip < firstStay.EntryAtUtc;
            if (!tripComesFirst && firstStay!.Refused) return Conflict("paper_access_overlap");
            // The last moment when the vehicle had certainly left. The exit itself stays unknown.
            var leftBefore = tripComesFirst ? firstTrip : firstStay!.EntryAtUtc;
            if (data.ExitNotRecorded && leftBefore is null)
                return Conflict("paper_exit_confirmation_not_needed");
            var closureToRepeat = leftBefore is null ? refusedAccess : null;

            var result = await accessStore.RegisterEntryInTransactionAsync(data.Entry, actorUserId,
                data.ObservedEntryAtUtc, data.ObservedExitAtUtc, importedAtUtc, cancellationToken, closureToRepeat, leftBefore);
            if (result.Status != VehicleAccessStoreRegistrationStatus.Success)
                return Conflict("paper_entry_" + result.Status);
            // Nothing else prevents the line, so only the person's confirmation is missing. Nothing is kept.
            if (leftBefore is not null && !data.ExitNotRecorded) return Conflict("paper_exit_not_recorded");
            var row = new ReconciliacaoContingencia(data.IncidentId, data.LineNumber,
                result.AccessRecord!.Id, data.PaperAuthorReference, actorUserId,
                data.ObservedEntryAtUtc, data.ObservedExitAtUtc, Microseconds(importedAtUtc),
                data.Justification, data.RequestKey, fingerprint, data.Entry.VehicleType);
            db.ReconciliacoesContingencia.Add(row);
            db.Auditorias.Add(Audit(row, actorUserId, importedAtUtc, "paper_imported", closureToRepeat?.Id, leftBefore));
            if (shortened is not null)
                db.Auditorias.Add(ShortenedAudit(shortened, row, actorUserId, importedAtUtc));
            await db.SaveChangesAsync(cancellationToken);
            await tx.CommitAsync(cancellationToken);
            committed = true;
            return Success(row);
        }
        catch (DbUpdateException ex) when (IsUniqueViolation(ex))
        {
            await tx.RollbackAsync(cancellationToken);
            return Conflict("paper_concurrent_conflict");
        }
        finally
        {
            if (!committed) db.ChangeTracker.Clear();
        }
    }

    /// <summary>
    /// A line saved without the exit holds the vehicle until its next known presence, which is only the latest
    /// possible exit. When a new line starts before that, the vehicle had left even earlier. Only lines nobody
    /// reviewed change, and the caller's transaction undoes it when the new line is not saved.
    /// </summary>
    private async Task<ShortenedExit?> ShortenUnrecordedExitAsync(string plate, DateTime entryAtUtc,
        int actorUserId, DateTime importedAtUtc, CancellationToken ct)
    {
        var unrecordedExits = accessStore.UnrecordedExitImports();
        var accessId = await (
            from record in db.RegistrosAcesso
            join vehicle in db.Veiculos on record.VeiculoId equals vehicle.Id
            join paper in db.ReconciliacoesContingencia on record.Id equals paper.RegistroAcessoId
            where vehicle.Placa == plate && paper.Status == StatusConferenciaContingencia.Pendente &&
                record.DataHoraSaida == null &&
                record.DataHoraEntrada < entryAtUtc && record.DataHoraRegularizacao > entryAtUtc &&
                unrecordedExits.Any(audit => audit.RegistroId == record.Id)
            orderby record.DataHoraEntrada
            select record.Id).FirstOrDefaultAsync(ct);
        if (accessId == 0) return null;
        // The row lock waits for a review being decided now.
        var line = await db.ReconciliacoesContingencia.FromSqlInterpolated(
            $"SELECT * FROM dbo.reconciliacoes_contingencia WHERE registro_acesso_id = {accessId} FOR UPDATE")
            .AsNoTracking().SingleAsync(ct);
        if (line.Status != StatusConferenciaContingencia.Pendente) return null;
        var access = await db.RegistrosAcesso.FromSqlInterpolated(
            $"SELECT * FROM dbo.registros_acesso WHERE id = {accessId} FOR UPDATE").SingleAsync(ct);
        var previous = access.DataHoraRegularizacao!.Value;
        access.AnteciparLimiteDaSaida(entryAtUtc, actorUserId, importedAtUtc);
        // Saved now, so the overlaps and the event slots below read the new limit.
        await db.SaveChangesAsync(ct);
        return new(line, previous, entryAtUtc);
    }

    public async Task<PaperReconciliationResult> TryReviewAsync(int accessRecordId, bool accept,
        string reason, int reviewerUserId, DateTime reviewedAtUtc, CancellationToken cancellationToken)
    {
        await using var tx = await db.Database.BeginTransactionAsync(cancellationToken);
        var committed = false;
        try
        {
            var row = await db.ReconciliacoesContingencia.FromSqlInterpolated(
                $"SELECT * FROM dbo.reconciliacoes_contingencia WHERE registro_acesso_id = {accessRecordId} FOR UPDATE")
                .SingleOrDefaultAsync(cancellationToken);
            if (row is null) return new(PaperReconciliationStatus.NotFound);
            if (row.DigitadoPorId == reviewerUserId) return new(PaperReconciliationStatus.Forbidden, Code: "paper_self_review");
            if (reviewedAtUtc < row.DigitadoEmUtc) return Conflict("paper_clock_before_import");
            bool changed;
            try { changed = row.Conferir(accept, reviewerUserId, reason, Microseconds(reviewedAtUtc)); }
            catch (InvalidOperationException) { return Conflict("paper_review_already_decided"); }
            if (changed)
            {
                db.Auditorias.Add(Audit(row, reviewerUserId, reviewedAtUtc, "paper_reviewed"));
                await db.SaveChangesAsync(cancellationToken);
            }
            await tx.CommitAsync(cancellationToken);
            committed = true;
            return Success(row);
        }
        finally
        {
            if (!committed) db.ChangeTracker.Clear();
        }
    }

    public async Task<PaperIncidentRecord?> RegisterIncidentAsync(RegisterPaperIncidentCommand command,
        int actorUserId, DateTime createdAtUtc, CancellationToken ct)
    {
        await using var tx = await db.Database.BeginTransactionAsync(ct);
        try
        {
            await LockAsync($"paper/incident/{command.IncidentId}", ct);
            var previous = await db.IncidentesContingencia.AsNoTracking().SingleOrDefaultAsync(
                x => x.ChaveIncidente == command.IncidentId, ct);
            if (previous is not null)
                return previous.CriadoPorId == actorUserId && previous.ReferenciaPapel == command.PaperReference.Trim() &&
                    previous.InicioUtc == Microseconds(command.StartedAt.UtcDateTime) && previous.FimUtc == Microseconds(command.EndedAt.UtcDateTime)
                    ? MapIncident(previous, await db.ReconciliacoesContingencia
                        .Where(x => x.IncidenteId == previous.ChaveIncidente)
                        .MaxAsync(x => (int?)x.NumeroLinha, ct))
                    : null;
            var incident = new IncidenteContingencia(command.IncidentId, command.PaperReference,
                Microseconds(command.StartedAt.UtcDateTime), Microseconds(command.EndedAt.UtcDateTime),
                actorUserId, Microseconds(createdAtUtc));
            db.IncidentesContingencia.Add(incident);
            await db.SaveChangesAsync(ct);
            db.Auditorias.Add(new Auditoria(createdAtUtc, TipoAcaoAuditoria.Inclusao,
                nameof(IncidenteContingencia), incident.Id, actorUserId,
                dadosNovos: JsonSerializer.Serialize(new { incidentId = incident.ChaveIncidente }),
                detalhes: "paper_incident_registered"));
            await db.SaveChangesAsync(ct);
            await tx.CommitAsync(ct);
            return MapIncident(incident);
        }
        catch
        {
            db.ChangeTracker.Clear();
            throw;
        }
    }

    public async Task<IReadOnlyList<PaperIncidentRecord>> ListIncidentsAsync(int page, int pageSize, CancellationToken ct) =>
        await db.IncidentesContingencia.AsNoTracking().OrderByDescending(x => x.InicioUtc).ThenBy(x => x.Id)
            .Skip((page - 1) * pageSize).Take(pageSize)
            .Select(x => new PaperIncidentRecord(x.ChaveIncidente, x.ReferenciaPapel, x.InicioUtc,
                x.FimUtc, x.CriadoPorId, x.CriadoEmUtc,
                db.ReconciliacoesContingencia.Where(line => line.IncidenteId == x.ChaveIncidente)
                    .Max(line => (int?)line.NumeroLinha))).ToListAsync(ct);

    public async Task<IReadOnlyList<PaperAuthor>> ListAuthorsAsync(CancellationToken ct)
    {
        var authors = await (
            from user in db.Usuarios.AsNoTracking()
            join person in db.Pessoas on user.PessoaId equals person.Id
            join profile in db.Perfis on user.PerfilId equals profile.Id
            where user.Ativo && person.Ativo &&
                (profile.Nome == ProfileNames.Doorman || profile.Nome == ProfileNames.SecurityGuard)
            select new PaperAuthor(person.Nome, profile.Nome)).ToListAsync(ct);
        // Sorted here because the order of accented letters depends on the collation of the database.
        return [.. authors.OrderBy(x => x.Name, NameOrder).ThenBy(x => x.Profile, StringComparer.Ordinal)];
    }

    public async Task<PaperReconciliationPage> SearchAsync(string? status, int? importedById, Guid? incidentId,
        int page, int pageSize, CancellationToken ct)
    {
        var query = db.ReconciliacoesContingencia.AsNoTracking();
        if (importedById.HasValue) query = query.Where(x => x.DigitadoPorId == importedById);
        if (incidentId.HasValue) query = query.Where(x => x.IncidenteId == incidentId);
        if (!string.IsNullOrEmpty(status))
        {
            var selected = Enum.Parse<StatusConferenciaContingencia>(status);
            query = query.Where(x => x.Status == selected);
        }
        var count = await query.CountAsync(ct);
        // A sheet is compared line by line; a line typed again comes after the refused one. The whole queue starts with the oldest typing.
        query = incidentId.HasValue
            ? query.OrderBy(x => x.NumeroLinha).ThenBy(x => x.DigitadoEmUtc).ThenBy(x => x.RegistroAcessoId)
            : query.OrderBy(x => x.DigitadoEmUtc).ThenBy(x => x.RegistroAcessoId);
        // Operators read only their own lines and do not receive the name of who reviewed them.
        var showReviewer = !importedById.HasValue;
        var items = await (from row in query.Skip((page - 1) * pageSize).Take(pageSize)
                           join incident in db.IncidentesContingencia on row.IncidenteId equals incident.ChaveIncidente
                           join access in db.RegistrosAcesso on row.RegistroAcessoId equals access.Id
                           join vehicle in db.Veiculos on access.VeiculoId equals vehicle.Id
                           join person in db.Pessoas on access.PessoaId equals person.Id
                           join category in db.CategoriasAcesso on access.CategoriaAcessoId equals category.Id
                           join typist in db.Usuarios on row.DigitadoPorId equals typist.Id
                           join typistPerson in db.Pessoas on typist.PessoaId equals typistPerson.Id
                           select new PaperReconciliationItem(row.RegistroAcessoId, row.IncidenteId,
                               row.NumeroLinha, row.ReferenciaAutorPapel, row.DigitadoPorId,
                               row.EntradaObservadaUtc, row.SaidaObservadaNoPapelUtc, row.DigitadoEmUtc,
                               row.Justificativa, row.Status.ToString(), row.ConferidoPorId,
                               row.ConferidoEmUtc, row.MotivoConferencia, vehicle.Placa!, person.Nome,
                               incident.ReferenciaPapel, category.Nome, access.Objetivo, vehicle.Tipo,
                               access.Observacao,
                               (from rule in db.AutorizacoesVeiculosEventos
                                join authorization in db.EventosAcesso on rule.EventoAcessoId equals authorization.Id
                                where rule.Id == access.AutorizacaoVeiculoEventoId
                                select authorization.Nome).FirstOrDefault(),
                               typistPerson.Nome,
                               showReviewer
                                   ? (from reviewer in db.Usuarios
                                      join reviewerPerson in db.Pessoas on reviewer.PessoaId equals reviewerPerson.Id
                                      where reviewer.Id == row.ConferidoPorId
                                      select reviewerPerson.Nome).FirstOrDefault()
                                   : null,
                               Array.Empty<string>(), row.TipoVeiculoNoPapel)).ToListAsync(ct);
        var corrected = await FindCorrectedFieldsAsync([.. items.Select(x => x.AccessRecordId)], ct);
        return new([.. items.Select(x => x with { CorrectedFields = [.. corrected[x.AccessRecordId]] })],
            count, page, pageSize);
    }

    /// <summary>
    /// A correction replaces the typed value in the access. A direct correction leaves the names of the
    /// fields in the audit; an approved request keeps both values. Two queries for the whole page.
    /// </summary>
    private async Task<ILookup<int, string>> FindCorrectedFieldsAsync(int[] accessRecordIds, CancellationToken ct)
    {
        var direct = await db.Auditorias.AsNoTracking()
            .Where(x => x.Entidade == nameof(RegistroAcesso) && accessRecordIds.Contains(x.RegistroId) &&
                x.DadosNovos != null && EF.Functions.JsonExists(x.DadosNovos, "changedFields"))
            .Select(x => new { x.RegistroId, x.DadosNovos }).ToListAsync(ct);
        var approved = await db.SolicitacoesCorrecaoAcesso.AsNoTracking()
            .Where(x => accessRecordIds.Contains(x.RegistroAcessoId) && x.Status == StatusSolicitacaoCorrecao.Aprovada)
            .Select(x => new
            {
                x.RegistroAcessoId,
                Category = x.Original.CategoriaAcessoId != x.Proposto.CategoriaAcessoId,
                Objective = x.Original.Objetivo != x.Proposto.Objetivo,
                Observation = x.Original.Observacao != x.Proposto.Observacao
            }).ToListAsync(ct);
        return direct
            .SelectMany(x => JsonSerializer.Deserialize<CorrectionAudit>(x.DadosNovos!, JsonSerializerOptions.Web)!
                .ChangedFields.Select(field => (Id: x.RegistroId, Field: field)))
            .Concat(approved.SelectMany(x => new[]
            {
                (Changed: x.Category, Field: "categoryName"),
                (Changed: x.Objective, Field: "objective"),
                (Changed: x.Observation, Field: "observation")
            }.Where(field => field.Changed).Select(field => (Id: x.RegistroAcessoId, field.Field))))
            .Distinct().OrderBy(x => x.Field, StringComparer.Ordinal)
            .ToLookup(x => x.Id, x => x.Field);
    }

    private static readonly StringComparer NameOrder =
        StringComparer.Create(CultureInfo.GetCultureInfo("pt-BR"), ignoreCase: true);

    private sealed record ShortenedExit(ReconciliacaoContingencia Line, DateTime PreviousUtc, DateTime LeftBeforeUtc);

    private sealed record CorrectionAudit(IReadOnlyList<string> ChangedFields);

    private Task<int> LockAsync(string key, CancellationToken ct) =>
        db.Database.ExecuteSqlAsync($"SELECT pg_advisory_xact_lock(hashtextextended({key}, 0))", ct);
    private static DateTime Microseconds(DateTime value) => value.AddTicks(-(value.Ticks % 10));
    private static bool IsUniqueViolation(DbUpdateException exception) =>
        exception.InnerException is PostgresException { SqlState: PostgresErrorCodes.UniqueViolation };
    private static PaperReconciliationResult Conflict(string code) => new(PaperReconciliationStatus.Conflict, Code: code);
    private static PaperReconciliationResult Success(ReconciliacaoContingencia row) => new(
        PaperReconciliationStatus.Success, new(row.RegistroAcessoId, row.Status.ToString(), row.DigitadoEmUtc));
    private static PaperIncidentRecord MapIncident(IncidenteContingencia row, int? lastLineNumber = null) => new(
        row.ChaveIncidente, row.ReferenciaPapel, row.InicioUtc, row.FimUtc, row.CriadoPorId, row.CriadoEmUtc, lastLineNumber);
    private static Auditoria ShortenedAudit(ShortenedExit shortened, ReconciliacaoContingencia next, int actor, DateTime at) =>
        new(at, TipoAcaoAuditoria.Alteracao, nameof(ReconciliacaoContingencia), shortened.Line.RegistroAcessoId, actor,
            dadosAnteriores: JsonSerializer.Serialize(new { leftBeforeUtc = shortened.PreviousUtc }),
            dadosNovos: JsonSerializer.Serialize(new
            {
                accessRecordId = shortened.Line.RegistroAcessoId,
                status = shortened.Line.Status.ToString(),
                operation = "shorten-exit-limit",
                leftBeforeUtc = shortened.LeftBeforeUtc,
                nextAccessRecordId = next.RegistroAcessoId
            }), detalhes: "paper_exit_limit_shortened");
    private static Auditoria Audit(ReconciliacaoContingencia row, int actor, DateTime at, string operation,
        int? closureRepeatedFrom = null, DateTime? leftBeforeUtc = null)
    {
        var facts = new Dictionary<string, object>
        {
            ["accessRecordId"] = row.RegistroAcessoId,
            ["status"] = row.Status.ToString()
        };
        if (closureRepeatedFrom is { } source) facts["closureRepeatedFrom"] = source;
        if (leftBeforeUtc is { } leftBefore)
        {
            facts["exitNotRecorded"] = true;
            facts["leftBeforeUtc"] = leftBefore;
        }
        return new(at, TipoAcaoAuditoria.Alteracao, nameof(ReconciliacaoContingencia), row.RegistroAcessoId, actor,
            dadosNovos: JsonSerializer.Serialize(facts), detalhes: operation);
    }
}
