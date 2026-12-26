namespace ControleAcessoVeiculos.Application.InstitutionalDrivers;

public interface IInstitutionalDriverStore
{
    Task<InstitutionalDriverStoreAuthorization> TryAuthorizeAsync(
        InstitutionalDriverData driver,
        int actorUserId,
        DateTime occurredAtUtc,
        CancellationToken cancellationToken);

    Task<IReadOnlyList<InstitutionalDriverRecord>> ListAsync(
        bool active,
        CancellationToken cancellationToken);

    Task<InstitutionalDriverStoreReactivationStatus> TryReactivateAsync(
        int driverId,
        bool confirmPossibleDuplicate,
        int actorUserId,
        DateTime occurredAtUtc,
        CancellationToken cancellationToken);

    Task<DeactivateInstitutionalDriverResult> TryDeactivateAsync(
        int driverId,
        int actorUserId,
        DateTime occurredAtUtc,
        CancellationToken cancellationToken);
}
