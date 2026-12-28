using ControleAcessoVeiculos.Application;
using ControleAcessoVeiculos.Application.AccessRecords;
using ControleAcessoVeiculos.Domain.Entities;
using ControleAcessoVeiculos.Domain.Enums;
using ControleAcessoVeiculos.Domain.Policies;
using ControleAcessoVeiculos.Infrastructure.Data;
using Microsoft.EntityFrameworkCore;
using Npgsql;
using System.Text.Json;

namespace ControleAcessoVeiculos.Infrastructure.AccessRecords;

public sealed class VehicleAccessStore(ControleAcessoVeiculosDbContext dbContext, TimeZoneInfo institutionalTimeZone)
    : IVehicleAccessStore
{
    private const string UnrecordedExitObservation =
        "Saída não anotada na folha. O veículo já tinha saído quando apareceu em outro registro.";

    public async Task<VehicleAccessStoreRegistration> TryRegisterEntryAsync(
        VehicleEntryData entry,
        int actorUserId,
        DateTime entryAtUtc,
        int? exitDeadlineMinutes,
        CancellationToken cancellationToken)
    {
        await using var transaction = await dbContext.Database.BeginTransactionAsync(
            cancellationToken);

        try
        {
            var result = await RegisterEntryInTransactionAsync(entry, actorUserId, entryAtUtc,
                null, entryAtUtc, cancellationToken, exitDeadlineMinutes: exitDeadlineMinutes);
            if (result.Status == VehicleAccessStoreRegistrationStatus.Success)
                await transaction.CommitAsync(cancellationToken);
            return result;
        }
        catch (DbUpdateException exception)
            when (exception.InnerException is PostgresException { SqlState: PostgresErrorCodes.UniqueViolation })
        {
            await transaction.RollbackAsync(cancellationToken);
            return Conflict(ConflictCodes.EntryConcurrentConflict);
        }
    }

    // General entries and fleet departures share this row lock, always taken before the event
    // row. NO KEY UPDATE keeps it compatible with foreign key checks of other transactions.
    internal async Task LockVehicleAsync(VehicleEntryData entry, CancellationToken cancellationToken)
    {
        if (entry.VehicleId.HasValue && entry.PersonId.HasValue)
        {
            await dbContext.Database.ExecuteSqlAsync(
                $"SELECT 1 FROM dbo.veiculos WHERE id = {entry.VehicleId.Value} FOR NO KEY UPDATE",
                cancellationToken);
            return;
        }

        // A new plate has no row to lock, so a paper line would not see an entry in progress.
        var plateKey = $"vehicle-entry/plate/{entry.Plate}";
        await dbContext.Database.ExecuteSqlAsync(
            $"SELECT pg_advisory_xact_lock(hashtextextended({plateKey}, 0))", cancellationToken);
        await dbContext.Database.ExecuteSqlAsync(
            $"SELECT 1 FROM dbo.veiculos WHERE placa = {entry.Plate} FOR NO KEY UPDATE",
            cancellationToken);
    }

    internal async Task<VehicleAccessStoreRegistration> RegisterEntryInTransactionAsync(
        VehicleEntryData entry, int actorUserId, DateTime entryAtUtc,
        DateTime? observedExitAtUtc, DateTime auditAtUtc, CancellationToken cancellationToken,
        RegistroAcesso? closureToRepeat = null, DateTime? leftBeforeUtc = null, int? exitDeadlineMinutes = null)
    {
        if (dbContext.Database.CurrentTransaction is null)
            throw new InvalidOperationException("Registration requires a caller-owned transaction.");
        var closedAtUtc = observedExitAtUtc ?? closureToRepeat?.DataHoraFimPermanencia ?? leftBeforeUtc;
        await LockVehicleAsync(entry, cancellationToken);
        Veiculo? vehicle;
        Pessoa? person = null;

        if (entry.VehicleId.HasValue && entry.PersonId.HasValue)
        {
            var activeOn = DateOnly.FromDateTime(TimeZoneInfo.ConvertTimeFromUtc(entryAtUtc, institutionalTimeZone));
            var selectedCandidate = await (
                from relationship in dbContext.PessoasVeiculos
                join candidateVehicle in dbContext.Veiculos
                    on relationship.VeiculoId equals candidateVehicle.Id
                join candidatePerson in dbContext.Pessoas
                    on relationship.PessoaId equals candidatePerson.Id
                where relationship.VeiculoId == entry.VehicleId.Value &&
                    relationship.PessoaId == entry.PersonId.Value &&
                    relationship.TipoRelacao == "Condutor" &&
                    relationship.Ativo &&
                    (!relationship.DataInicio.HasValue ||
                        relationship.DataInicio.Value <= activeOn) &&
                    (!relationship.DataFim.HasValue ||
                        relationship.DataFim.Value >= activeOn) &&
                    candidateVehicle.Ativo &&
                    !candidateVehicle.EhInstitucional &&
                    candidateVehicle.Placa != null &&
                    candidatePerson.Ativo &&
                    (candidatePerson.CadastroCampusConferidoEm == null || candidatePerson.CadastroCampusAtivo) &&
                    (!candidatePerson.DataNascimento.HasValue || candidatePerson.DataNascimento <= activeOn.AddYears(-18))
                select new
                {
                    Vehicle = candidateVehicle,
                    Person = candidatePerson
                }).SingleOrDefaultAsync(cancellationToken);

            if (selectedCandidate is null)
            {
                return Conflict(
                    VehicleAccessStoreRegistrationStatus.CandidateUnavailable);
            }

            vehicle = selectedCandidate.Vehicle;
            person = selectedCandidate.Person;
        }
        else
        {
            vehicle = await dbContext.Veiculos.SingleOrDefaultAsync(
                item => item.Placa == entry.Plate,
                cancellationToken);
        }

        if (vehicle is not null && !vehicle.Ativo)
        {
            return Conflict(ConflictCodes.EntryDataInactive);
        }

        if (!closedAtUtc.HasValue && vehicle is not null && await dbContext.RegistrosAcesso.AnyAsync(
                item => item.VeiculoId == vehicle.Id &&
                    item.Status == StatusRegistroAcesso.Aberto,
                cancellationToken))
        {
            return Conflict(ConflictCodes.VehicleHasOpenAccess);
        }

        if (!closedAtUtc.HasValue && vehicle is not null &&
            await dbContext.UsosVeiculosInstitucionais.AnyAsync(
                item => item.VeiculoId == vehicle.Id &&
                    item.Status != StatusUsoVeiculoInstitucional.Concluido,
                cancellationToken))
        {
            return Conflict(VehicleAccessStoreRegistrationStatus.VehicleInFleetUsage);
        }

        EventoAcesso? eventAuthorization = null;
        AutorizacaoVeiculoEvento? eventVehicleRule = null;
        if (entry.EventAuthorizationId.HasValue)
        {
            eventAuthorization = await dbContext.EventosAcesso
                .FromSqlInterpolated(
                    $"SELECT * FROM dbo.eventos_acesso WHERE id = {entry.EventAuthorizationId.Value} FOR UPDATE")
                .SingleOrDefaultAsync(cancellationToken);

            if (eventAuthorization is null)
            {
                return Conflict(VehicleAccessStoreRegistrationStatus.EventNotFound);
            }

            if (!eventAuthorization.Ativo)
            {
                return Conflict(VehicleAccessStoreRegistrationStatus.EventInactive);
            }

            if (entryAtUtc < eventAuthorization.Inicio ||
                entryAtUtc > eventAuthorization.Fim)
            {
                return Conflict(VehicleAccessStoreRegistrationStatus.EventOutsideWindow);
            }

            var rules = await dbContext.AutorizacoesVeiculosEventos
                .Where(rule => rule.EventoAcessoId == eventAuthorization.Id)
                .ToListAsync(cancellationToken);
            var effectivePlate = vehicle?.Placa ?? entry.Plate;
            eventVehicleRule = rules.FirstOrDefault(rule => rule.Placa == effectivePlate);

            if (eventVehicleRule is null)
            {
                var vehicleType = string.IsNullOrWhiteSpace(vehicle?.Tipo)
                    ? entry.VehicleType
                    : vehicle.Tipo;
                if (!string.IsNullOrWhiteSpace(vehicleType))
                {
                    var normalizedVehicleType = vehicleType.Trim().ToUpperInvariant();
                    eventVehicleRule = rules.FirstOrDefault(rule =>
                        rule.Placa == null &&
                        rule.TipoVeiculo == normalizedVehicleType);
                }
            }

            if (eventVehicleRule is null)
            {
                return Conflict(
                    VehicleAccessStoreRegistrationStatus.EventVehicleNotAuthorized);
            }

            var occupiedQuantity = await GetMaximumOccupancyAsync(
                eventVehicleRule.Id,
                entryAtUtc,
                closedAtUtc,
                cancellationToken);
            if (occupiedQuantity >= eventVehicleRule.Quantidade)
            {
                return Conflict(VehicleAccessStoreRegistrationStatus.EventQuotaExceeded);
            }
        }

        if (vehicle is null)
        {
            vehicle = new Veiculo(
                entry.Plate,
                entry.VehicleType,
                identificacaoVeiculo: null,
                ehInstitucional: false,
                entry.Brand,
                entry.Model,
                entry.Color,
                entry.Year);
            dbContext.Veiculos.Add(vehicle);
        }
        // The fleet catalog belongs to the profiles that manage it, not to the gatehouse.
        else if (!vehicle.EhInstitucional && vehicle.PreencherTipo(entry.VehicleType, auditAtUtc))
        {
            dbContext.Auditorias.Add(
                VehicleTypeAudit.Create(vehicle, "access-entry", actorUserId, auditAtUtc));
        }

        if (person is null &&
            entry.DocumentType is not null && entry.DocumentNumber is not null)
        {
            person = await dbContext.Pessoas.SingleOrDefaultAsync(
                item => item.DocumentoTipo == entry.DocumentType &&
                    item.DocumentoNumero == entry.DocumentNumber,
                cancellationToken);
        }

        if (person is not null && (!person.Ativo ||
            (person.CadastroCampusConferidoEm != null && !person.CadastroCampusAtivo)))
        {
            return Conflict(ConflictCodes.EntryDataInactive);
        }

        if (person is null)
        {
            person = new Pessoa(
                entry.DriverName,
                entry.DocumentType,
                entry.DocumentNumber);
            dbContext.Pessoas.Add(person);
        }

        var category = await dbContext.CategoriasAcesso.SingleOrDefaultAsync(
            item => item.Nome == entry.CategoryName,
            cancellationToken);

        if (category is not null && !category.Ativo)
        {
            return Conflict(ConflictCodes.EntryDataInactive);
        }

        if (category is null)
        {
            category = new CategoriaAcesso(
                entry.CategoryName,
                "Categoria preliminar do MVP; sujeita à validação do cliente.");
            dbContext.CategoriasAcesso.Add(category);
        }

        await dbContext.SaveChangesAsync(cancellationToken);

        var relationshipExists = await dbContext.PessoasVeiculos.AnyAsync(
            item => item.PessoaId == person.Id &&
                item.VeiculoId == vehicle.Id &&
                item.TipoRelacao == "Condutor",
            cancellationToken);

        if (!relationshipExists)
        {
            dbContext.PessoasVeiculos.Add(new PessoaVeiculo(
                person.Id,
                vehicle.Id,
                "Condutor",
                DateOnly.FromDateTime(TimeZoneInfo.ConvertTimeFromUtc(entryAtUtc, institutionalTimeZone))));
        }

        var accessRecord = new RegistroAcesso(
            vehicle.Id,
            person.Id,
            category.Id,
            entryAtUtc,
            entry.Objective,
            actorUserId,
            entry.Observation,
            eventVehicleRule?.Id);
        if (exitDeadlineMinutes.HasValue)
            accessRecord.DefinirPrazoSaida(exitDeadlineMinutes.Value);
        if (observedExitAtUtc.HasValue)
            accessRecord.RegistrarSaida(observedExitAtUtc.Value, actorUserId);
        else if (closureToRepeat is not null)
            accessRecord.RepetirEncerramento(closureToRepeat);
        else if (leftBeforeUtc.HasValue)
            accessRecord.RegistrarEncerramentoExcepcional(MotivoEncerramentoExcepcional.RegistroDeSaidaOmitido,
                UnrecordedExitObservation, null, leftBeforeUtc.Value, actorUserId, auditAtUtc);
        dbContext.RegistrosAcesso.Add(accessRecord);

        await dbContext.SaveChangesAsync(cancellationToken);

        dbContext.Auditorias.Add(CreateEntryAudit(
            accessRecord,
            eventAuthorization,
            actorUserId,
            auditAtUtc));
        await dbContext.SaveChangesAsync(cancellationToken);

        return new VehicleAccessStoreRegistration(
            VehicleAccessStoreRegistrationStatus.Success,
            Map(
                accessRecord,
                vehicle,
                person,
                category,
                eventAuthorization));
    }

    /// <summary>Requires the event row lock, which serializes every entry linked to its rules.</summary>
    private async Task<int> GetMaximumOccupancyAsync(
        int eventVehicleRuleId,
        DateTime entryAtUtc,
        DateTime? exitAtUtc,
        CancellationToken cancellationToken)
    {
        // An exceptional closure may have no observed exit; the regularization then frees the slot.
        var stays = await dbContext.RegistrosAcesso
            .AsNoTracking()
            .Where(record => record.AutorizacaoVeiculoEventoId == eventVehicleRuleId &&
                (record.Status == StatusRegistroAcesso.Aberto ||
                    !dbContext.ReconciliacoesContingencia.Any(paper => paper.RegistroAcessoId == record.Id &&
                        paper.Status == StatusConferenciaContingencia.Recusada)))
            .Select(record => new
            {
                record.DataHoraEntrada,
                Fim = record.DataHoraSaida ?? record.DataHoraRegularizacao
            })
            .Where(stay => (stay.Fim == null || stay.Fim > entryAtUtc) &&
                (exitAtUtc == null || stay.DataHoraEntrada <= exitAtUtc))
            .ToListAsync(cancellationToken);

        return EventOccupancyPolicy.MaximumSimultaneous(
            stays.Select(stay => new EventStay(stay.DataHoraEntrada, stay.Fim)),
            entryAtUtc,
            exitAtUtc);
    }

    public async Task<IReadOnlyList<VehicleAccessRecord>> ListOpenAsync(
        CancellationToken cancellationToken) =>
        await ProjectRecords(dbContext.RegistrosAcesso
                .AsNoTracking()
                .Where(item => item.Status == StatusRegistroAcesso.Aberto)
                .OrderBy(item => item.DataHoraEntrada))
            .ToListAsync(cancellationToken);

    public async Task<PagedVehicleAccessResult> SearchAsync(
        VehicleAccessSearchCriteria criteria,
        CancellationToken cancellationToken)
    {
        var accessRecords = dbContext.RegistrosAcesso
            .AsNoTracking()
            .Where(item => item.DataHoraEntrada >= criteria.FromUtc &&
                item.DataHoraEntrada <= criteria.ToUtc);

        if (criteria.Plate is not null)
        {
            accessRecords = accessRecords.Where(item => dbContext.Veiculos.Any(vehicle =>
                vehicle.Id == item.VeiculoId &&
                vehicle.Placa != null &&
                vehicle.Placa.StartsWith(criteria.Plate)));
        }

        if (criteria.DriverName is not null)
        {
            var pattern = $"%{EscapeLikePattern(criteria.DriverName)}%";
            accessRecords = accessRecords.Where(item => dbContext.Pessoas.Any(person =>
                person.Id == item.PessoaId &&
                EF.Functions.ILike(person.Nome, pattern, "\\")));
        }

        if (criteria.CategoryName is not null)
        {
            accessRecords = accessRecords.Where(item =>
                dbContext.CategoriasAcesso.Any(category =>
                    category.Id == item.CategoriaAcessoId &&
                    category.Nome == criteria.CategoryName));
        }

        if (criteria.Status is { } status)
        {
            accessRecords = accessRecords.Where(item => item.Status == status);
        }

        var totalCount = await accessRecords.CountAsync(cancellationToken);
        var items = await ProjectRecords(accessRecords
                .OrderByDescending(item => item.DataHoraEntrada)
                .ThenByDescending(item => item.Id)
                .Skip((criteria.Page - 1) * criteria.PageSize)
                .Take(criteria.PageSize))
            .ToListAsync(cancellationToken);
        var totalPages = totalCount == 0
            ? 0
            : ((totalCount - 1) / criteria.PageSize) + 1;

        return new(
            items,
            criteria.Page,
            criteria.PageSize,
            totalCount,
            totalPages);
    }

    public async Task<VehicleAccessCorrectionStoreResult> TryCorrectAsync(
        int accessRecordId,
        VehicleAccessCorrectionData correction,
        int actorUserId,
        DateTime correctedAtUtc,
        CancellationToken cancellationToken)
    {
        await using var transaction = await dbContext.Database.BeginTransactionAsync(
            cancellationToken);

        try
        {
            var accessRecord = await dbContext.RegistrosAcesso
                .FromSqlInterpolated(
                    $"SELECT * FROM dbo.registros_acesso WHERE id = {accessRecordId} FOR UPDATE")
                .SingleOrDefaultAsync(cancellationToken);

            if (accessRecord is null)
            {
                return new(
                    VehicleAccessCorrectionStoreStatus.NotFound,
                    null);
            }

            var category = await dbContext.CategoriasAcesso.SingleOrDefaultAsync(
                item => item.Nome == correction.CategoryName,
                cancellationToken);

            if (category is not null && !category.Ativo)
            {
                return new(
                    VehicleAccessCorrectionStoreStatus.Conflict,
                    null,
                    ConflictCodes.AccessCategoryInactive);
            }

            if (category is null)
            {
                category = new CategoriaAcesso(
                    correction.CategoryName,
                    "Categoria preliminar do MVP; sujeita à validação do cliente.");
                dbContext.CategoriasAcesso.Add(category);
                await dbContext.SaveChangesAsync(cancellationToken);
            }

            var previousCategoryId = accessRecord.CategoriaAcessoId;
            var previousObjective = accessRecord.Objetivo;
            var previousObservation = accessRecord.Observacao;
            var changed = accessRecord.CorrigirDados(
                category.Id,
                correction.Objective,
                correction.Observation,
                actorUserId,
                correctedAtUtc);

            if (!changed)
            {
                return new(
                    VehicleAccessCorrectionStoreStatus.Conflict,
                    null,
                    ConflictCodes.AccessCorrectionUnchanged);
            }

            var changedFields = new List<string>(3);
            if (previousCategoryId != accessRecord.CategoriaAcessoId)
            {
                changedFields.Add("categoryName");
            }

            if (previousObjective != accessRecord.Objetivo)
            {
                changedFields.Add("objective");
            }

            if (previousObservation != accessRecord.Observacao)
            {
                changedFields.Add("observation");
            }

            dbContext.Auditorias.Add(CreateCorrectionAudit(
                accessRecord,
                actorUserId,
                correctedAtUtc,
                correction.Justification,
                changedFields));
            await dbContext.SaveChangesAsync(cancellationToken);

            var result = await ProjectRecords(dbContext.RegistrosAcesso
                    .AsNoTracking()
                    .Where(item => item.Id == accessRecordId))
                .SingleAsync(cancellationToken);

            await transaction.CommitAsync(cancellationToken);
            return new(
                VehicleAccessCorrectionStoreStatus.Success,
                result);
        }
        catch (DbUpdateException exception)
            when (exception.InnerException is PostgresException
            {
                SqlState: PostgresErrorCodes.UniqueViolation
            })
        {
            await transaction.RollbackAsync(cancellationToken);
            return new(
                VehicleAccessCorrectionStoreStatus.Conflict,
                null,
                ConflictCodes.AccessCorrectionConcurrentConflict);
        }
    }

    public async Task<ExtendExitDeadlineResult> TryExtendExitDeadlineAsync(
        int accessRecordId,
        int minutes,
        DateTime expectedExitDeadlineAtUtc,
        int actorUserId,
        DateTime extendedAtUtc,
        CancellationToken cancellationToken)
    {
        await using var transaction = await dbContext.Database.BeginTransactionAsync(
            cancellationToken);

        // The same row lock of the exit, so whoever comes second sees the change of the first.
        var accessRecord = await dbContext.RegistrosAcesso
            .FromSqlInterpolated(
                $"SELECT * FROM dbo.registros_acesso WHERE id = {accessRecordId} FOR UPDATE")
            .SingleOrDefaultAsync(cancellationToken);

        if (accessRecord is null)
        {
            return new(ExtendExitDeadlineStatus.NotFound);
        }

        if (accessRecord.Status != StatusRegistroAcesso.Aberto)
        {
            return new(ExtendExitDeadlineStatus.AccessClosed);
        }

        if (accessRecord.PrazoSaida is not { } previousDeadline)
        {
            return new(ExtendExitDeadlineStatus.WithoutDeadline);
        }

        if (previousDeadline != expectedExitDeadlineAtUtc)
        {
            return new(ExtendExitDeadlineStatus.DeadlineChanged);
        }

        accessRecord.ProrrogarPrazoSaida(minutes, extendedAtUtc, actorUserId);
        dbContext.Auditorias.Add(new Auditoria(
            extendedAtUtc,
            TipoAcaoAuditoria.Alteracao,
            nameof(RegistroAcesso),
            accessRecord.Id,
            actorUserId,
            dadosAnteriores: JsonSerializer.Serialize(new { exitDeadlineAtUtc = previousDeadline }),
            dadosNovos: JsonSerializer.Serialize(new { exitDeadlineAtUtc = accessRecord.PrazoSaida }),
            detalhes: "Vehicle access exit deadline extended."));
        await dbContext.SaveChangesAsync(cancellationToken);

        var result = await ProjectRecords(dbContext.RegistrosAcesso
                .AsNoTracking()
                .Where(item => item.Id == accessRecordId))
            .SingleAsync(cancellationToken);

        await transaction.CommitAsync(cancellationToken);
        return new(ExtendExitDeadlineStatus.Success, result);
    }

    public async Task<CloseVehicleAccessResult> TryCloseAsync(
        int accessRecordId,
        int actorUserId,
        DateTime exitAtUtc,
        CancellationToken cancellationToken)
    {
        await using var transaction = await dbContext.Database.BeginTransactionAsync(
            cancellationToken);

        var accessRecord = await dbContext.RegistrosAcesso
            .FromSqlInterpolated(
                $"SELECT * FROM dbo.registros_acesso WHERE id = {accessRecordId} FOR UPDATE")
            .SingleOrDefaultAsync(cancellationToken);

        if (accessRecord is null)
        {
            return new CloseVehicleAccessResult(
                CloseVehicleAccessStatus.NotFound,
                null);
        }

        if (accessRecord.Status != StatusRegistroAcesso.Aberto)
        {
            return new CloseVehicleAccessResult(
                CloseVehicleAccessStatus.Conflict,
                null);
        }

        accessRecord.RegistrarSaida(exitAtUtc, actorUserId);
        dbContext.Auditorias.Add(CreateExitAudit(accessRecord, actorUserId, exitAtUtc));
        await dbContext.SaveChangesAsync(cancellationToken);

        var result = await ProjectRecords(dbContext.RegistrosAcesso
                .AsNoTracking()
                .Where(item => item.Id == accessRecordId))
            .SingleAsync(cancellationToken);

        await transaction.CommitAsync(cancellationToken);
        return new CloseVehicleAccessResult(CloseVehicleAccessStatus.Success, result);
    }

    public async Task<CloseVehicleAccessResult> TryCloseExceptionallyAsync(
        int accessRecordId,
        ExceptionalVehicleAccessClosureData closure,
        int actorUserId,
        DateTime regularizedAtUtc,
        CancellationToken cancellationToken)
    {
        await using var transaction = await dbContext.Database.BeginTransactionAsync(
            cancellationToken);

        var accessRecord = await dbContext.RegistrosAcesso
            .FromSqlInterpolated(
                $"SELECT * FROM dbo.registros_acesso WHERE id = {accessRecordId} FOR UPDATE")
            .SingleOrDefaultAsync(cancellationToken);

        if (accessRecord is null)
        {
            return new(CloseVehicleAccessStatus.NotFound, null);
        }

        if (accessRecord.Status != StatusRegistroAcesso.Aberto)
        {
            return new(CloseVehicleAccessStatus.Conflict, null);
        }

        if (closure.ObservedExitAtUtc < accessRecord.DataHoraEntrada)
        {
            return new(
                CloseVehicleAccessStatus.Invalid,
                null,
                new Dictionary<string, string[]>
                {
                    ["observedExitAtUtc"] =
                        ["O horário observado de saída não pode ser anterior à entrada."]
                });
        }

        accessRecord.RegistrarEncerramentoExcepcional(
            closure.Reason,
            closure.Observation,
            closure.ObservedExitAtUtc,
            regularizedAtUtc,
            actorUserId);
        dbContext.Auditorias.Add(CreateExceptionalClosureAudit(
            accessRecord,
            actorUserId,
            regularizedAtUtc));
        await dbContext.SaveChangesAsync(cancellationToken);

        var result = await ProjectRecords(dbContext.RegistrosAcesso
                .AsNoTracking()
                .Where(item => item.Id == accessRecordId))
            .SingleAsync(cancellationToken);

        await transaction.CommitAsync(cancellationToken);
        return new(CloseVehicleAccessStatus.Success, result);
    }

    private static Auditoria CreateEntryAudit(
        RegistroAcesso accessRecord,
        EventoAcesso? eventAuthorization,
        int actorUserId,
        DateTime occurredAtUtc) =>
        new(
            occurredAtUtc,
            TipoAcaoAuditoria.Inclusao,
            nameof(RegistroAcesso),
            accessRecord.Id,
            actorUserId,
            dadosNovos: JsonSerializer.Serialize(new
            {
                status = accessRecord.Status.ToString(),
                vehicleId = accessRecord.VeiculoId,
                personId = accessRecord.PessoaId,
                accessCategoryId = accessRecord.CategoriaAcessoId,
                eventAuthorizationId = eventAuthorization?.Id,
                eventVehicleRuleId = accessRecord.AutorizacaoVeiculoEventoId,
                exitDeadlineAtUtc = accessRecord.PrazoSaida
            }),
            detalhes: "Vehicle access entry registered.");

    private static Auditoria CreateExitAudit(
        RegistroAcesso accessRecord,
        int actorUserId,
        DateTime occurredAtUtc) =>
        new(
            occurredAtUtc,
            TipoAcaoAuditoria.Alteracao,
            nameof(RegistroAcesso),
            accessRecord.Id,
            actorUserId,
            dadosAnteriores: JsonSerializer.Serialize(new
            {
                status = StatusRegistroAcesso.Aberto.ToString()
            }),
            dadosNovos: JsonSerializer.Serialize(new
            {
                status = StatusRegistroAcesso.Encerrado.ToString(),
                exitAtUtc = occurredAtUtc
            }),
            detalhes: "Vehicle access exit registered.");

    private static Auditoria CreateCorrectionAudit(
        RegistroAcesso accessRecord,
        int actorUserId,
        DateTime occurredAtUtc,
        string justification,
        IReadOnlyCollection<string> changedFields) =>
        new(
            occurredAtUtc,
            TipoAcaoAuditoria.Alteracao,
            nameof(RegistroAcesso),
            accessRecord.Id,
            actorUserId,
            dadosNovos: JsonSerializer.Serialize(new
            {
                changedFields
            }),
            detalhes: justification);

    private static Auditoria CreateExceptionalClosureAudit(
        RegistroAcesso accessRecord,
        int actorUserId,
        DateTime occurredAtUtc) =>
        new(
            occurredAtUtc,
            TipoAcaoAuditoria.Alteracao,
            nameof(RegistroAcesso),
            accessRecord.Id,
            actorUserId,
            dadosAnteriores: JsonSerializer.Serialize(new
            {
                status = StatusRegistroAcesso.Aberto.ToString(),
                exitAtUtc = (DateTime?)null
            }),
            dadosNovos: JsonSerializer.Serialize(new
            {
                status = StatusRegistroAcesso.Encerrado.ToString(),
                closureType = TipoEncerramentoAcesso.Excepcional.ToString(),
                exceptionalClosureReason =
                    accessRecord.MotivoEncerramentoExcepcional!.Value.ToString(),
                exitAtUtc = accessRecord.DataHoraSaida,
                regularizedAtUtc = accessRecord.DataHoraRegularizacao,
                observationRecorded = true,
                source = "Api"
            }),
            detalhes: "Vehicle access exceptionally closed.");

    /// <summary>
    /// The import of each line saved without the exit that nobody recorded. RegistroId is the access. Only the
    /// audit tells this closure from one that the system had registered and a line typed again repeated.
    /// </summary>
    internal IQueryable<Auditoria> UnrecordedExitImports() =>
        dbContext.Auditorias.AsNoTracking().Where(audit =>
            audit.Entidade == nameof(ReconciliacaoContingencia) && audit.Detalhes == "paper_imported" &&
            audit.DadosNovos != null && EF.Functions.JsonExists(audit.DadosNovos, "exitNotRecorded"));

    private IQueryable<VehicleAccessRecord> ProjectRecords(
        IQueryable<RegistroAcesso> accessRecords)
    {
        var unrecordedExits = UnrecordedExitImports();
        return from accessRecord in accessRecords
               join vehicle in dbContext.Veiculos.AsNoTracking()
                   on accessRecord.VeiculoId equals vehicle.Id
               join person in dbContext.Pessoas.AsNoTracking()
                   on accessRecord.PessoaId equals person.Id
               join category in dbContext.CategoriasAcesso.AsNoTracking()
                   on accessRecord.CategoriaAcessoId equals category.Id
               join eventRule in dbContext.AutorizacoesVeiculosEventos.AsNoTracking()
                   on accessRecord.AutorizacaoVeiculoEventoId equals (int?)eventRule.Id
                   into eventRules
               from eventRule in eventRules.DefaultIfEmpty()
               join eventAuthorization in dbContext.EventosAcesso.AsNoTracking()
                   on (eventRule == null ? null : (int?)eventRule.EventoAcessoId)
                   equals (int?)eventAuthorization.Id
                   into eventAuthorizations
               from eventAuthorization in eventAuthorizations.DefaultIfEmpty()
               join reconciliation in dbContext.ReconciliacoesContingencia.AsNoTracking()
                   on accessRecord.Id equals reconciliation.RegistroAcessoId into reconciliations
               from reconciliation in reconciliations.DefaultIfEmpty()
               select new VehicleAccessRecord(
                   accessRecord.Id,
                   vehicle.Id,
                   vehicle.Placa!,
                   person.Id,
                   person.Nome,
                   category.Nome,
                   accessRecord.Objetivo,
                   accessRecord.DataHoraEntrada,
                   accessRecord.DataHoraSaida,
                   accessRecord.Status.ToString(),
                   accessRecord.CriadoPorId,
                   accessRecord.AtualizadoPorId,
                   accessRecord.Observacao,
                   eventAuthorization == null ? null : eventAuthorization.Id,
                   eventAuthorization == null ? null : eventAuthorization.Nome,
                   eventRule == null ? null : eventRule.Id,
                   accessRecord.TipoEncerramento == null
                       ? null
                       : accessRecord.TipoEncerramento.ToString(),
                   accessRecord.MotivoEncerramentoExcepcional == null
                       ? null
                       : accessRecord.MotivoEncerramentoExcepcional.ToString(),
                   accessRecord.ObservacaoEncerramentoExcepcional,
                   // An exit nobody recorded frees the vehicle before the line is typed. Readers get the typing time.
                   reconciliation != null && accessRecord.DataHoraSaida == null &&
                       accessRecord.DataHoraRegularizacao != null &&
                       unrecordedExits.Any(audit => audit.RegistroId == accessRecord.Id)
                       ? reconciliation.DigitadoEmUtc
                       : accessRecord.DataHoraRegularizacao,
                   vehicle.Tipo,
                   reconciliation == null ? null : reconciliation.Status.ToString(),
                   accessRecord.PrazoSaida);
    }

    private static VehicleAccessRecord Map(
        RegistroAcesso accessRecord,
        Veiculo vehicle,
        Pessoa person,
        CategoriaAcesso category,
        EventoAcesso? eventAuthorization) =>
        new(
            accessRecord.Id,
            vehicle.Id,
            vehicle.Placa!,
            person.Id,
            person.Nome,
            category.Nome,
            accessRecord.Objetivo,
            accessRecord.DataHoraEntrada,
            accessRecord.DataHoraSaida,
            accessRecord.Status.ToString(),
            accessRecord.CriadoPorId,
            accessRecord.AtualizadoPorId,
            accessRecord.Observacao,
            eventAuthorization?.Id,
            eventAuthorization?.Nome,
            accessRecord.AutorizacaoVeiculoEventoId,
            accessRecord.TipoEncerramento?.ToString(),
            accessRecord.MotivoEncerramentoExcepcional?.ToString(),
            accessRecord.ObservacaoEncerramentoExcepcional,
            accessRecord.DataHoraRegularizacao,
            vehicle.Tipo,
            ExitDeadlineAtUtc: accessRecord.PrazoSaida);

    private static VehicleAccessStoreRegistration Conflict(VehicleAccessStoreRegistrationStatus status) =>
        new(status, null);

    private static VehicleAccessStoreRegistration Conflict(string code) =>
        new(VehicleAccessStoreRegistrationStatus.Conflict, null, code);

    private static string EscapeLikePattern(string value) =>
        value.Replace("\\", "\\\\", StringComparison.Ordinal)
            .Replace("%", "\\%", StringComparison.Ordinal)
            .Replace("_", "\\_", StringComparison.Ordinal);
}
