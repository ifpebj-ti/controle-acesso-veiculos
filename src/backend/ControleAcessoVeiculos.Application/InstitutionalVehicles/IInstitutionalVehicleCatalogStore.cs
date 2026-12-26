namespace ControleAcessoVeiculos.Application.InstitutionalVehicles;

public interface IInstitutionalVehicleCatalogStore
{
    Task<InstitutionalVehicleStoreRegistration> TryCreateAsync(
        InstitutionalVehicleData vehicle,
        bool confirmFleetTransfer,
        int actorUserId,
        DateTime createdAtUtc,
        CancellationToken cancellationToken);

    Task<IReadOnlyList<InstitutionalVehicleRecord>> ListAsync(
        bool active,
        CancellationToken cancellationToken);

    /// <param name="expectedVersionUtc">Last change the editor saw, in microseconds; null skips the check.</param>
    Task<InstitutionalVehicleStoreUpdate> TryUpdateAsync(
        int vehicleId,
        InstitutionalVehicleData vehicle,
        DateTime? expectedVersionUtc,
        int actorUserId,
        DateTime updatedAtUtc,
        CancellationToken cancellationToken);

    Task<InstitutionalVehicleStoreStateStatus> TrySetActiveAsync(
        int vehicleId,
        bool active,
        int actorUserId,
        DateTime updatedAtUtc,
        CancellationToken cancellationToken);
}
