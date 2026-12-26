using System.Text.Json;
using ControleAcessoVeiculos.Application.InstitutionalVehicleUsages;
using ControleAcessoVeiculos.Domain.Entities;
using ControleAcessoVeiculos.Domain.Enums;
using ControleAcessoVeiculos.Infrastructure.Data;
using Microsoft.EntityFrameworkCore;
using Npgsql;

namespace ControleAcessoVeiculos.Infrastructure.InstitutionalVehicleUsages;

public sealed class MileageCorrectionStore(ControleAcessoVeiculosDbContext dbContext)
    : IMileageCorrectionStore
{
    public async Task<MileageCorrectionResult> SubmitAsync(
        int usageId, SubmitMileageCorrectionCommand command, int actorId,
        DateTime nowUtc, CancellationToken cancellationToken)
    {
        await using var transaction = await dbContext.Database.BeginTransactionAsync(cancellationToken);
        try
        {
            var usage = await LockUsageAsync(usageId, cancellationToken);
            if (usage is null) return new(MileageCorrectionStatus.NotFound);

            var previous = await GetByKeyAsync(command.RequestKey, actorId, canReview: false, cancellationToken);
            if (previous is not null)
            {
                return previous.UsageId == usageId && previous.Original == command.Original &&
                    previous.Proposed == command.Proposed && previous.Justification == command.Justification
                    ? new(MileageCorrectionStatus.Success, previous)
                    : new(MileageCorrectionStatus.RequestKeyReused);
            }

            if (await dbContext.SolicitacoesCorrecaoQuilometragem.AnyAsync(
                x => x.UsoVeiculoInstitucionalId == usageId && x.Status == StatusSolicitacaoCorrecao.Pendente,
                cancellationToken))
            {
                return new(MileageCorrectionStatus.AlreadyPending);
            }

            var original = ToDomain(command.Original);
            if (Current(usage) != original) return new(MileageCorrectionStatus.BaseChanged);

            var request = new SolicitacaoCorrecaoQuilometragem(command.RequestKey, usageId, actorId,
                original, ToDomain(command.Proposed), command.Justification, nowUtc);
            dbContext.SolicitacoesCorrecaoQuilometragem.Add(request);
            await dbContext.SaveChangesAsync(cancellationToken);
            AddRequestAudit(request, actorId, nowUtc, TipoAcaoAuditoria.Inclusao, "Requested");
            await dbContext.SaveChangesAsync(cancellationToken);
            var result = await ReadAsync(request.Id, showDecider: false, cancellationToken);
            await transaction.CommitAsync(cancellationToken);
            return new(MileageCorrectionStatus.Created, result);
        }
        catch (DbUpdateException exception) when (exception.InnerException is PostgresException
        { SqlState: PostgresErrorCodes.UniqueViolation })
        {
            // The usage lock serializes requests for one trip, so only the same key sent at
            // the same time for another trip reaches this point.
            await transaction.RollbackAsync(cancellationToken);
            return new(MileageCorrectionStatus.RequestKeyReused);
        }
    }

    public async Task<MileageCorrectionResult> DecideAsync(
        int requestId, StatusSolicitacaoCorrecao decision, string reason,
        int actorId, DateTime nowUtc, CancellationToken cancellationToken)
    {
        var usageId = await dbContext.SolicitacoesCorrecaoQuilometragem
            .Where(x => x.Id == requestId).Select(x => (int?)x.UsoVeiculoInstitucionalId)
            .SingleOrDefaultAsync(cancellationToken);
        if (usageId is null) return new(MileageCorrectionStatus.NotFound);
        // Only a reviewer approves or rejects; anyone who requested can cancel.
        var showDecider = decision != StatusSolicitacaoCorrecao.Cancelada;

        await using var transaction = await dbContext.Database.BeginTransactionAsync(cancellationToken);
        // Submission, decision and return lock the usage first; the request comes after it.
        var usage = (await LockUsageAsync(usageId.Value, cancellationToken))!;
        var request = await dbContext.SolicitacoesCorrecaoQuilometragem
            .FromSqlInterpolated($"SELECT * FROM dbo.solicitacoes_correcao_quilometragem WHERE id = {requestId} FOR UPDATE")
            .SingleAsync(cancellationToken);
        var isRequester = request.SolicitadoPorId == actorId;
        if (isRequester != (decision == StatusSolicitacaoCorrecao.Cancelada))
        {
            return new(MileageCorrectionStatus.Forbidden);
        }

        if (request.Status != StatusSolicitacaoCorrecao.Pendente)
        {
            return request.Status == decision && request.DecididoPorId == actorId && request.MotivoDecisao == reason
                ? new(MileageCorrectionStatus.Success, await ReadAsync(requestId, showDecider, cancellationToken))
                : new(MileageCorrectionStatus.AlreadyDecided);
        }

        // Clock adjustments between servers must not reject a decision or break its chronology.
        var decidedAtUtc = nowUtc < request.SolicitadoEmUtc ? request.SolicitadoEmUtc : nowUtc;
        if (decision == StatusSolicitacaoCorrecao.Aprovada)
        {
            var current = Current(usage);
            if (request.AplicarSobre(current) is not { } corrected)
                return new(MileageCorrectionStatus.BaseChanged);
            request.Aprovar(actorId, reason, decidedAtUtc, current);
            usage.CorrigirQuilometragem(corrected, decidedAtUtc);
            dbContext.Auditorias.Add(new(decidedAtUtc, TipoAcaoAuditoria.Alteracao,
                nameof(UsoVeiculoInstitucional), usage.Id, actorId,
                dadosAnteriores: AuditMileage(current, requestId),
                dadosNovos: AuditMileage(corrected, requestId),
                detalhes: "Institutional vehicle mileage corrected."));
        }
        else if (decision == StatusSolicitacaoCorrecao.Rejeitada)
        {
            request.Rejeitar(actorId, reason, decidedAtUtc);
        }
        else
        {
            request.Cancelar(actorId, reason, decidedAtUtc);
        }

        AddRequestAudit(request, actorId, decidedAtUtc, TipoAcaoAuditoria.Alteracao, decision.ToString());
        await dbContext.SaveChangesAsync(cancellationToken);
        var result = await ReadAsync(requestId, showDecider, cancellationToken);
        await transaction.CommitAsync(cancellationToken);
        return new(MileageCorrectionStatus.Success, result);
    }

    public Task<MileageCorrectionRecord?> GetAsync(
        int requestId, int actorId, bool canReview, CancellationToken cancellationToken) =>
        Project(Visible(actorId, canReview).Where(x => x.Id == requestId), canReview)
            .SingleOrDefaultAsync(cancellationToken);

    public Task<MileageCorrectionRecord?> GetByKeyAsync(
        Guid requestKey, int actorId, bool canReview, CancellationToken cancellationToken) =>
        Project(Visible(actorId, canReview: false).Where(x => x.ChaveRequisicao == requestKey), canReview)
            .SingleOrDefaultAsync(cancellationToken);

    public async Task<MileageCorrectionPage> SearchAsync(
        int actorId, bool canReview, StatusSolicitacaoCorrecao? status,
        int page, int pageSize, CancellationToken cancellationToken)
    {
        var query = Visible(actorId, canReview);
        if (status is { } requestedStatus) query = query.Where(x => x.Status == requestedStatus);
        var count = await query.CountAsync(cancellationToken);
        var items = await Project(query.OrderByDescending(x => x.SolicitadoEmUtc).ThenByDescending(x => x.Id)
                .Skip((page - 1) * pageSize).Take(pageSize), canReview)
            .ToListAsync(cancellationToken);
        return new(items, page, pageSize, count, (int)Math.Ceiling(count / (double)pageSize));
    }

    private IQueryable<SolicitacaoCorrecaoQuilometragem> Visible(int actorId, bool canReview) =>
        dbContext.SolicitacoesCorrecaoQuilometragem.Where(x => canReview || x.SolicitadoPorId == actorId);

    private Task<UsoVeiculoInstitucional?> LockUsageAsync(int id, CancellationToken cancellationToken) =>
        dbContext.UsosVeiculosInstitucionais.FromSqlInterpolated(
            $"SELECT * FROM dbo.usos_veiculos_institucionais WHERE id = {id} FOR UPDATE")
            .SingleOrDefaultAsync(cancellationToken);

    private Task<MileageCorrectionRecord> ReadAsync(
        int requestId, bool showDecider, CancellationToken cancellationToken) =>
        Project(dbContext.SolicitacoesCorrecaoQuilometragem.Where(x => x.Id == requestId), showDecider)
            .SingleAsync(cancellationToken);

    // The gatehouse does not receive the name of who decided, as in the paper queue.
    private IQueryable<MileageCorrectionRecord> Project(
        IQueryable<SolicitacaoCorrecaoQuilometragem> query, bool showDecider) =>
        from request in query.AsNoTracking()
        join usage in dbContext.UsosVeiculosInstitucionais on request.UsoVeiculoInstitucionalId equals usage.Id
        join vehicle in dbContext.Veiculos on usage.VeiculoId equals vehicle.Id
        join driver in dbContext.Pessoas on usage.MotoristaId equals driver.Id
        join requester in dbContext.Usuarios on request.SolicitadoPorId equals requester.Id
        join requesterPerson in dbContext.Pessoas on requester.PessoaId equals requesterPerson.Id
        orderby request.SolicitadoEmUtc descending, request.Id descending
        select new MileageCorrectionRecord(request.Id, usage.Id, vehicle.Placa, vehicle.IdentificacaoVeiculo,
            driver.Nome, request.ChaveRequisicao, request.Status.ToString(), request.SolicitadoPorId,
            request.SolicitadoEmUtc,
            new(request.Original.Saida, request.Original.Retorno),
            new(request.Proposto.Saida, request.Proposto.Retorno),
            new(usage.QuilometragemSaida, usage.QuilometragemEntrada),
            request.Justificativa, request.DecididoPorId, request.DecididoEmUtc, request.MotivoDecisao,
            requesterPerson.Nome,
            showDecider
                ? (from decider in dbContext.Usuarios
                   join deciderPerson in dbContext.Pessoas on decider.PessoaId equals deciderPerson.Id
                   where decider.Id == request.DecididoPorId
                   select deciderPerson.Nome).FirstOrDefault()
                : null);

    private static QuilometragemViagem Current(UsoVeiculoInstitucional usage) =>
        new(usage.QuilometragemSaida, usage.QuilometragemEntrada);

    private static QuilometragemViagem ToDomain(MileageCorrectionValues values) =>
        new(values.DepartureMileage!.Value, values.ReturnMileage);

    private static string AuditMileage(QuilometragemViagem values, int requestId) =>
        JsonSerializer.Serialize(new
        {
            departureMileage = values.Saida,
            returnMileage = values.Retorno,
            correctionRequestId = requestId
        });

    private void AddRequestAudit(SolicitacaoCorrecaoQuilometragem request, int actorId, DateTime atUtc,
        TipoAcaoAuditoria type, string action) =>
        dbContext.Auditorias.Add(new(atUtc, type, nameof(SolicitacaoCorrecaoQuilometragem), request.Id, actorId,
            dadosNovos: JsonSerializer.Serialize(new { action, usageId = request.UsoVeiculoInstitucionalId }),
            detalhes: "Mileage correction review; justification and reason stay in the request."));
}
