using ControleAcessoVeiculos.Domain.Enums;

namespace ControleAcessoVeiculos.Application.InstitutionalVehicleUsages;

public interface IMileageCorrectionStore
{
    Task<MileageCorrectionResult> SubmitAsync(
        int usageId, SubmitMileageCorrectionCommand command, int actorId,
        DateTime nowUtc, CancellationToken cancellationToken);

    Task<MileageCorrectionResult> DecideAsync(
        int requestId, StatusSolicitacaoCorrecao decision, string reason,
        int actorId, DateTime nowUtc, CancellationToken cancellationToken);

    Task<MileageCorrectionRecord?> GetAsync(
        int requestId, int actorId, bool canReview, CancellationToken cancellationToken);

    /// <summary>Reads an own request. The name of who decided it is only for who can review.</summary>
    Task<MileageCorrectionRecord?> GetByKeyAsync(
        Guid requestKey, int actorId, bool canReview, CancellationToken cancellationToken);

    Task<MileageCorrectionPage> SearchAsync(
        int actorId, bool canReview, StatusSolicitacaoCorrecao? status,
        int page, int pageSize, CancellationToken cancellationToken);
}
