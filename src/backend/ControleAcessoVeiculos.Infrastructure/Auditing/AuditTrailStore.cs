using ControleAcessoVeiculos.Infrastructure.Search;
using ControleAcessoVeiculos.Application.Auditing;
using ControleAcessoVeiculos.Infrastructure.Data;
using ControleAcessoVeiculos.Domain.Entities;
using ControleAcessoVeiculos.Domain.Enums;
using Microsoft.EntityFrameworkCore;

namespace ControleAcessoVeiculos.Infrastructure.Auditing;

public sealed class AuditTrailStore(ControleAcessoVeiculosDbContext dbContext)
    : IAuditTrailStore
{
    public async Task<PagedAuditTrailResult> SearchAsync(
        AuditTrailSearchCriteria criteria,
        CancellationToken cancellationToken)
    {
        var audits = dbContext.Auditorias.AsNoTracking();
        var visibleAudits = criteria.Scope switch
        {
            AuditTrailScope.Complete => audits,
            AuditTrailScope.Operational => OperationalEvents(audits),
            _ => throw new ArgumentOutOfRangeException(nameof(criteria))
        };

        var query = visibleAudits.Where(audit =>
                audit.DataHora >= criteria.FromUtc &&
                audit.DataHora < criteria.ToUtc);

        if (criteria.Action is { } action)
        {
            query = query.Where(audit => audit.TipoAcao == action);
        }

        if (criteria.Entity is not null)
        {
            query = query.Where(audit => EF.Functions.ILike(audit.Entidade, LiteralLikePattern.Escape(criteria.Entity), "\\"));
        }

        if (criteria.RecordId is { } recordId)
        {
            query = query.Where(audit => audit.RegistroId == recordId);
        }

        if (criteria.ActorUserId is { } actorUserId)
        {
            query = query.Where(audit => audit.UsuarioId == actorUserId);
        }

        if (criteria.SystemOnly.HasValue)
        {
            query = criteria.SystemOnly.Value
                ? query.Where(audit => audit.UsuarioId == null)
                : query.Where(audit => audit.UsuarioId != null);
        }

        var totalCount = await query.CountAsync(cancellationToken);
        var items = await query
            .OrderByDescending(audit => audit.DataHora)
            .ThenByDescending(audit => audit.Id)
            .Skip((criteria.Page - 1) * criteria.PageSize)
            .Take(criteria.PageSize)
            .Select(audit => new AuditTrailRecord(
                audit.Id,
                audit.DataHora,
                audit.TipoAcao.ToString(),
                audit.Entidade,
                audit.RegistroId,
                audit.UsuarioId,
                audit.Detalhes,
                audit.DadosAnteriores,
                audit.DadosNovos))
            .ToListAsync(cancellationToken);

        return new(
            await new AuditTrailContext(dbContext, criteria.Scope).DescribeAsync(items, cancellationToken),
            criteria.Page,
            criteria.PageSize,
            totalCount,
            (int)Math.Ceiling(totalCount / (double)criteria.PageSize));
    }

    private static IQueryable<Auditoria> OperationalEvents(IQueryable<Auditoria> audits) =>
        audits.Where(audit =>
            ((audit.TipoAcao == TipoAcaoAuditoria.Inclusao || audit.TipoAcao == TipoAcaoAuditoria.Alteracao) &&
                (audit.Entidade == nameof(RegistroAcesso) ||
                 audit.Entidade == nameof(SolicitacaoCorrecaoAcesso) ||
                 audit.Entidade == nameof(EventoAcesso) ||
                 audit.Entidade == nameof(Veiculo) ||
                 audit.Entidade == nameof(MotoristaInstitucional) ||
                 audit.Entidade == nameof(UsoVeiculoInstitucional) ||
                 audit.Entidade == nameof(SolicitacaoCorrecaoQuilometragem))) ||
            (audit.Entidade == nameof(IncidenteContingencia) && audit.TipoAcao == TipoAcaoAuditoria.Inclusao) ||
            (audit.Entidade == nameof(ReconciliacaoContingencia) && audit.TipoAcao == TipoAcaoAuditoria.Alteracao) ||
            (audit.Entidade == nameof(Pessoa) && audit.DadosNovos != null &&
                ((audit.TipoAcao == TipoAcaoAuditoria.Inclusao &&
                    EF.Functions.JsonContains(audit.DadosNovos, """{"source":"institutional-driver-authorization"}""")) ||
                 ((audit.TipoAcao == TipoAcaoAuditoria.Inclusao || audit.TipoAcao == TipoAcaoAuditoria.Alteracao) &&
                    EF.Functions.JsonContains(audit.DadosNovos, """{"source":"campus-driver-registry"}""")))));
}
