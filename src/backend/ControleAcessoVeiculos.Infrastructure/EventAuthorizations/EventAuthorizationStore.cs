using ControleAcessoVeiculos.Infrastructure.Search;
using System.Text.Json;
using ControleAcessoVeiculos.Application;
using ControleAcessoVeiculos.Application.EventAuthorizations;
using ControleAcessoVeiculos.Domain.Entities;
using ControleAcessoVeiculos.Domain.Enums;
using ControleAcessoVeiculos.Infrastructure.Data;
using Microsoft.EntityFrameworkCore;
using Npgsql;

namespace ControleAcessoVeiculos.Infrastructure.EventAuthorizations;

public sealed class EventAuthorizationStore(
    ControleAcessoVeiculosDbContext dbContext) : IEventAuthorizationStore
{
    public async Task<EventAuthorizationStoreResult> TryCreateAsync(
        EventAuthorizationData data,
        int actorUserId,
        DateTime occurredAtUtc,
        CancellationToken cancellationToken)
    {
        var signature = data.RequestKey is null ? null : RequestSignature.Compute(data);
        if (await FindCreatedAsync(data.RequestKey, signature, actorUserId, cancellationToken) is { } created)
        {
            return created;
        }

        await using var transaction = await dbContext.Database.BeginTransactionAsync(
            cancellationToken);

        try
        {
            var entity = new EventoAcesso(
                data.Name,
                data.Responsible,
                null,
                data.StartsAtUtc,
                data.EndsAtUtc,
                data.Area,
                data.OvernightAllowed,
                data.ParkingLocation,
                data.Notes,
                actorUserId,
                occurredAtUtc);
            entity.DefinirContato(data.ResponsibleEmail, data.ResponsiblePhone);
            if (data.RequestKey is { } requestKey)
            {
                entity.IdentificarRequisicao(requestKey, signature!);
            }

            dbContext.EventosAcesso.Add(entity);
            await dbContext.SaveChangesAsync(cancellationToken);

            var rules = CreateRules(entity.Id, data.VehicleRules);
            dbContext.AutorizacoesVeiculosEventos.AddRange(rules);
            dbContext.Auditorias.Add(CreateAudit(
                entity,
                actorUserId,
                occurredAtUtc,
                TipoAcaoAuditoria.Inclusao,
                rules.Length,
                details: "Event authorization created."));

            await dbContext.SaveChangesAsync(cancellationToken);
            await transaction.CommitAsync(cancellationToken);

            return new(
                EventAuthorizationStoreStatus.Success,
                Map(entity, rules));
        }
        catch (DbUpdateException exception) when (IsConstraintViolation(exception))
        {
            await transaction.RollbackAsync(cancellationToken);
            dbContext.ChangeTracker.Clear();

            // The index refuses the second of two simultaneous requests only after the first commits.
            return await FindCreatedAsync(data.RequestKey, signature, actorUserId, cancellationToken) ??
                new(EventAuthorizationStoreStatus.Conflict, null,
                    ConflictCode: ConflictCodes.EventAuthorizationConflict);
        }
    }

    /// <summary>The event this person already created with the key, as it is now, or null.</summary>
    private async Task<EventAuthorizationStoreResult?> FindCreatedAsync(
        Guid? requestKey,
        string? signature,
        int actorUserId,
        CancellationToken cancellationToken)
    {
        if (requestKey is null)
        {
            return null;
        }

        var entity = await dbContext.EventosAcesso.AsNoTracking().SingleOrDefaultAsync(
            item => item.CriadoPorId == actorUserId && item.ChaveRequisicao == requestKey,
            cancellationToken);
        if (entity is null)
        {
            return null;
        }

        if (entity.AssinaturaRequisicao != signature)
        {
            return Refused(ConflictCodes.EventAuthorizationRequestKeyReused, "requestKey",
                "Esta chave já foi usada para salvar um evento com outros dados.");
        }

        var rules = (await LoadRulesAsync([entity.Id], cancellationToken)).GetValueOrDefault(entity.Id, []);
        var usages = await LoadUsagesAsync(rules.Select(rule => rule.Id).ToArray(), cancellationToken);
        return new(EventAuthorizationStoreStatus.AlreadyCreated, Map(entity, rules, usages));
    }

    public async Task<PagedEventAuthorizations> SearchAsync(
        EventAuthorizationSearchCriteria criteria,
        CancellationToken cancellationToken)
    {
        var query = dbContext.EventosAcesso
            .AsNoTracking()
            .Where(entity =>
                entity.Inicio < criteria.ToUtc &&
                entity.Fim >= criteria.FromUtc);

        if (criteria.Name is not null)
        {
            query = query.Where(entity =>
                EF.Functions.ILike(entity.Nome, LiteralLikePattern.Contains(criteria.Name), "\\"));
        }

        if (criteria.Active is { } active)
        {
            query = query.Where(entity => entity.Ativo == active);
        }

        var totalCount = await query.CountAsync(cancellationToken);
        var entities = await query
            .OrderBy(entity => entity.Inicio)
            .ThenBy(entity => entity.Id)
            .Skip((criteria.Page - 1) * criteria.PageSize)
            .Take(criteria.PageSize)
            .ToListAsync(cancellationToken);
        var rules = await LoadRulesAsync(
            entities.Select(entity => entity.Id).ToArray(),
            cancellationToken);
        var usages = await LoadUsagesAsync(
            rules.Values.SelectMany(items => items).Select(rule => rule.Id).ToArray(),
            cancellationToken);

        return new(
            entities.Select(entity => Map(
                entity,
                rules.GetValueOrDefault(entity.Id, []),
                usages)).ToArray(),
            criteria.Page,
            criteria.PageSize,
            totalCount,
            (int)Math.Ceiling(totalCount / (double)criteria.PageSize));
    }

    public async Task<EventAuthorizationStoreResult> TryUpdateAsync(
        int eventId,
        EventAuthorizationData data,
        int actorUserId,
        DateTime occurredAtUtc,
        CancellationToken cancellationToken)
    {
        await using var transaction = await dbContext.Database.BeginTransactionAsync(
            cancellationToken);

        try
        {
            var entity = await LockEventAsync(eventId, cancellationToken);
            if (entity is null)
            {
                return new(EventAuthorizationStoreStatus.NotFound, null);
            }

            if (!entity.Ativo)
            {
                return Refused(ConflictCodes.EventAuthorizationCancelled, "event",
                    "O evento está cancelado e não pode ser alterado.");
            }

            if (data.ExpectedVersionUtc is { } expected &&
                expected != (entity.DataAlteracao ?? entity.DataCriacao))
            {
                return Refused(
                    ConflictCodes.EventAuthorizationVersionChanged,
                    "version",
                    "Outra pessoa alterou este evento. Recarregue para ver a versão atual antes de salvar.");
            }

            // A client that only knows the single contact must not erase the other channel.
            var keepsContact = data.LegacyContact is not null &&
                data.LegacyContact == entity.ContatoResponsavel;
            if (!keepsContact && data.ResponsibleEmail is null && data.ResponsiblePhone is null)
            {
                return new(EventAuthorizationStoreStatus.Invalid, null, new Dictionary<string, string[]>
                {
                    ["responsibleContact"] = [EventAuthorizationService.InvalidLegacyContactMessage]
                });
            }

            var currentRules = await dbContext.AutorizacoesVeiculosEventos
                .Where(rule => rule.EventoAcessoId == eventId)
                .OrderBy(rule => rule.Id)
                .ToListAsync(cancellationToken);
            var usages = await LoadUsagesAsync(
                currentRules.Select(rule => rule.Id).ToArray(),
                cancellationToken);
            var errors = FindRuleConflicts(currentRules, data.VehicleRules, usages);
            if ((entity.Inicio != data.StartsAtUtc || entity.Fim != data.EndsAtUtc) &&
                await HasEntryOutsideAsync(usages.Keys.ToArray(), data.StartsAtUtc, data.EndsAtUtc, cancellationToken))
            {
                errors["period"] =
                    ["O período do evento precisa incluir todas as entradas já registradas."];
            }

            if (errors.Count > 0)
            {
                return new(EventAuthorizationStoreStatus.Conflict, null, errors,
                    ConflictCodes.EventAuthorizationHasEntries);
            }

            var previousContact = entity.ObterContato();
            var previous = new
            {
                hadResponsibleContact = entity.ContatoResponsavel is not null,
                hadResponsibleEmail = previousContact.Email is not null,
                hadResponsiblePhone = previousContact.Telefone is not null,
                parkingLocation = entity.LocalEstacionamento.ToString(),
                vehicleRuleCount = currentRules.Count
            };

            var contactStored = !keepsContact &&
                entity.DefinirContato(data.ResponsibleEmail, data.ResponsiblePhone);
            var currentContact = entity.ObterContato();
            var eventChanged = entity.Atualizar(
                data.Name,
                data.Responsible,
                entity.ContatoResponsavel,
                data.StartsAtUtc,
                data.EndsAtUtc,
                data.Area,
                data.OvernightAllowed,
                data.ParkingLocation,
                data.Notes,
                actorUserId,
                occurredAtUtc);

            var resultingRules = ApplyRules(eventId, currentRules, data.VehicleRules, out var ruleChanges);

            if (!eventChanged && !contactStored && ruleChanges.Total == 0)
            {
                return new(
                    EventAuthorizationStoreStatus.Success,
                    Map(entity, currentRules, usages));
            }

            if (!eventChanged)
            {
                entity.RegistrarAlteracao(actorUserId, occurredAtUtc);
            }

            dbContext.Auditorias.Add(new Auditoria(
                occurredAtUtc,
                TipoAcaoAuditoria.Alteracao,
                nameof(EventoAcesso),
                entity.Id,
                actorUserId,
                dadosAnteriores: JsonSerializer.Serialize(previous),
                dadosNovos: JsonSerializer.Serialize(new
                {
                    active = entity.Ativo,
                    startsAtUtc = entity.Inicio,
                    endsAtUtc = entity.Fim,
                    overnightAllowed = entity.PermitePernoite,
                    hadResponsibleContact = entity.ContatoResponsavel is not null,
                    hadResponsibleEmail = currentContact.Email is not null,
                    hadResponsiblePhone = currentContact.Telefone is not null,
                    responsibleContactChanged = currentContact != previousContact,
                    parkingLocation = entity.LocalEstacionamento.ToString(),
                    vehicleRuleCount = resultingRules.Length,
                    vehicleRulesAdded = ruleChanges.Added,
                    vehicleRulesUpdated = ruleChanges.Updated,
                    vehicleRulesRemoved = ruleChanges.Removed
                }),
                detalhes: "Event authorization updated."));
            await dbContext.SaveChangesAsync(cancellationToken);
            await transaction.CommitAsync(cancellationToken);

            return new(
                EventAuthorizationStoreStatus.Success,
                Map(entity, resultingRules, usages));
        }
        catch (DbUpdateException exception) when (IsConstraintViolation(exception))
        {
            await transaction.RollbackAsync(cancellationToken);
            return new(EventAuthorizationStoreStatus.Conflict, null,
                ConflictCode: ConflictCodes.EventAuthorizationConflict);
        }
    }

    public async Task<EventAuthorizationStoreStatus> TryCancelAsync(
        int eventId,
        int actorUserId,
        DateTime occurredAtUtc,
        CancellationToken cancellationToken)
    {
        await using var transaction = await dbContext.Database.BeginTransactionAsync(
            cancellationToken);
        var entity = await LockEventAsync(eventId, cancellationToken);

        if (entity is null)
        {
            return EventAuthorizationStoreStatus.NotFound;
        }

        if (!entity.Ativo)
        {
            return EventAuthorizationStoreStatus.Conflict;
        }

        entity.Cancelar(actorUserId, occurredAtUtc);
        dbContext.Auditorias.Add(new Auditoria(
            occurredAtUtc,
            TipoAcaoAuditoria.Alteracao,
            nameof(EventoAcesso),
            entity.Id,
            actorUserId,
            dadosAnteriores: JsonSerializer.Serialize(new { active = true }),
            dadosNovos: JsonSerializer.Serialize(new { active = false }),
            detalhes: "Event authorization cancelled."));
        await dbContext.SaveChangesAsync(cancellationToken);
        await transaction.CommitAsync(cancellationToken);

        return EventAuthorizationStoreStatus.Success;
    }

    private Task<EventoAcesso?> LockEventAsync(
        int eventId,
        CancellationToken cancellationToken) =>
        dbContext.EventosAcesso
            .FromSqlInterpolated(
                $"SELECT * FROM dbo.eventos_acesso WHERE id = {eventId} FOR UPDATE")
            .SingleOrDefaultAsync(cancellationToken);

    private async Task<Dictionary<int, IReadOnlyList<AutorizacaoVeiculoEvento>>> LoadRulesAsync(
        IReadOnlyCollection<int> eventIds,
        CancellationToken cancellationToken)
    {
        if (eventIds.Count == 0)
        {
            return [];
        }

        var rules = await dbContext.AutorizacoesVeiculosEventos
            .AsNoTracking()
            .Where(rule => eventIds.Contains(rule.EventoAcessoId))
            .OrderBy(rule => rule.TipoVeiculo)
            .ThenBy(rule => rule.Placa)
            .ToListAsync(cancellationToken);

        return rules
            .GroupBy(rule => rule.EventoAcessoId)
            .ToDictionary(
                group => group.Key,
                group => (IReadOnlyList<AutorizacaoVeiculoEvento>)group.ToArray());
    }

    private static AutorizacaoVeiculoEvento[] CreateRules(
        int eventId,
        IEnumerable<EventVehicleRuleData> rules) =>
        rules.Select(rule => new AutorizacaoVeiculoEvento(
            eventId,
            rule.VehicleType,
            rule.Quantity,
            rule.Plate)).ToArray();

    private async Task<Dictionary<int, RuleUsage>> LoadUsagesAsync(
        IReadOnlyCollection<int> ruleIds,
        CancellationToken cancellationToken)
    {
        if (ruleIds.Count == 0)
        {
            return [];
        }

        return await dbContext.RegistrosAcesso
            .AsNoTracking()
            .Where(record => record.AutorizacaoVeiculoEventoId.HasValue &&
                ruleIds.Contains(record.AutorizacaoVeiculoEventoId.Value))
            .GroupBy(record => record.AutorizacaoVeiculoEventoId!.Value)
            .Select(group => new
            {
                RuleId = group.Key,
                TotalEntries = group.Count(),
                Present = group.Count(record => record.Status == StatusRegistroAcesso.Aberto)
            })
            .ToDictionaryAsync(
                item => item.RuleId,
                item => new RuleUsage(item.TotalEntries, item.Present),
                cancellationToken);
    }

    /// <summary>
    /// A plate, or the vehicle type when there is no plate, identifies a rule within its event.
    /// The caller holds the event lock, so no entry can be linked while the rules are compared.
    /// </summary>
    private static (string? Plate, string? VehicleType) KeyOf(string? plate, string vehicleType) =>
        plate is null ? (null, vehicleType) : (plate, null);

    private static Dictionary<string, string[]> FindRuleConflicts(
        IEnumerable<AutorizacaoVeiculoEvento> current,
        IReadOnlyList<EventVehicleRuleData> requested,
        IReadOnlyDictionary<int, RuleUsage> usages)
    {
        var errors = new Dictionary<string, string[]>();
        var positions = requested
            .Select((rule, index) => (Key: KeyOf(rule.Plate, rule.VehicleType), Index: index))
            .ToDictionary(item => item.Key, item => item.Index);

        foreach (var rule in current)
        {
            var usage = usages.GetValueOrDefault(rule.Id);
            if (usage.TotalEntries == 0)
            {
                continue;
            }

            if (!positions.TryGetValue(KeyOf(rule.Placa, rule.TipoVeiculo), out var index))
            {
                errors[$"removedVehicleRules[{rule.Id}]"] =
                    ["Veículo com entrada registrada não pode ser removido nem ter a placa ou o tipo trocado."];
            }
            else if (requested[index].VehicleType != rule.TipoVeiculo)
            {
                errors[$"vehicleRules[{index}]"] =
                    ["Veículo com entrada registrada não pode ter o tipo trocado."];
            }
            else if (requested[index].Quantity < rule.Quantidade &&
                requested[index].Quantity < usage.Present)
            {
                errors[$"vehicleRules[{index}]"] =
                    [$"A quantidade não pode ser menor que os veículos presentes agora ({usage.Present})."];
            }
        }

        return errors;
    }

    private AutorizacaoVeiculoEvento[] ApplyRules(
        int eventId,
        IReadOnlyCollection<AutorizacaoVeiculoEvento> current,
        IReadOnlyCollection<EventVehicleRuleData> requested,
        out RuleChanges changes)
    {
        var remaining = current.ToDictionary(rule => KeyOf(rule.Placa, rule.TipoVeiculo));
        var result = new List<AutorizacaoVeiculoEvento>(requested.Count);
        var added = 0;
        var updated = 0;

        foreach (var item in requested)
        {
            if (remaining.Remove(KeyOf(item.Plate, item.VehicleType), out var rule))
            {
                updated += rule.Alterar(item.VehicleType, item.Quantity) ? 1 : 0;
            }
            else
            {
                rule = new AutorizacaoVeiculoEvento(eventId, item.VehicleType, item.Quantity, item.Plate);
                dbContext.AutorizacoesVeiculosEventos.Add(rule);
                added++;
            }

            result.Add(rule);
        }

        dbContext.AutorizacoesVeiculosEventos.RemoveRange(remaining.Values);
        changes = new(added, updated, remaining.Count);
        return [.. result];
    }

    private Task<bool> HasEntryOutsideAsync(
        IReadOnlyCollection<int> ruleIds,
        DateTime startsAtUtc,
        DateTime endsAtUtc,
        CancellationToken cancellationToken) =>
        dbContext.RegistrosAcesso.AnyAsync(
            record => record.AutorizacaoVeiculoEventoId.HasValue &&
                ruleIds.Contains(record.AutorizacaoVeiculoEventoId.Value) &&
                (record.DataHoraEntrada < startsAtUtc || record.DataHoraEntrada > endsAtUtc),
            cancellationToken);

    private static EventAuthorizationStoreResult Refused(string code, string key, string message) =>
        new(
            EventAuthorizationStoreStatus.Conflict,
            null,
            new Dictionary<string, string[]> { [key] = [message] },
            code);

    private readonly record struct RuleChanges(int Added, int Updated, int Removed)
    {
        public int Total => Added + Updated + Removed;
    }

    private static EventAuthorizationRecord Map(
        EventoAcesso entity,
        IEnumerable<AutorizacaoVeiculoEvento> rules,
        IReadOnlyDictionary<int, RuleUsage>? usages = null) =>
        new(
            entity.Id,
            entity.Nome,
            entity.Responsavel,
            entity.ContatoResponsavel,
            entity.ObterContato().Email,
            entity.ObterContato().Telefone,
            entity.Inicio,
            entity.Fim,
            entity.LocalArea,
            entity.PermitePernoite,
            entity.LocalEstacionamento.ToString(),
            entity.Observacao,
            entity.Ativo,
            entity.CriadoPorId,
            entity.DataCriacao,
            entity.AtualizadoPorId,
            entity.DataAlteracao,
            rules.Select(rule => MapRule(
                rule,
                usages?.GetValueOrDefault(rule.Id) ?? default)).ToArray());

    private static EventVehicleRuleRecord MapRule(
        AutorizacaoVeiculoEvento rule,
        RuleUsage usage) =>
        new(
            rule.Id,
            rule.TipoVeiculo,
            rule.Quantidade,
            rule.Placa,
            usage.TotalEntries,
            Math.Max(0, rule.Quantidade - usage.Present),
            usage.Present,
            usage.TotalEntries);

    private readonly record struct RuleUsage(int TotalEntries, int Present);

    private static Auditoria CreateAudit(
        EventoAcesso entity,
        int actorUserId,
        DateTime occurredAtUtc,
        TipoAcaoAuditoria action,
        int vehicleRuleCount,
        string details) =>
        new(
            occurredAtUtc,
            action,
            nameof(EventoAcesso),
            entity.Id,
            actorUserId,
            dadosNovos: JsonSerializer.Serialize(new
            {
                active = entity.Ativo,
                startsAtUtc = entity.Inicio,
                endsAtUtc = entity.Fim,
                overnightAllowed = entity.PermitePernoite,
                parkingLocation = entity.LocalEstacionamento.ToString(),
                vehicleRuleCount
            }),
            detalhes: details);

    private static bool IsConstraintViolation(DbUpdateException exception) =>
        exception.InnerException is PostgresException
        {
            SqlState: PostgresErrorCodes.UniqueViolation or
                PostgresErrorCodes.CheckViolation
        };
}
