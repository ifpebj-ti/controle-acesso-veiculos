namespace ControleAcessoVeiculos.Application.VehicleTypes;

public interface IVehicleTypeCorrectionStore
{
    Task<VehicleTypeCorrectionStoreStatus> TryCorrectAsync(
        int vehicleId,
        string? expectedType,
        string newType,
        string reason,
        int actorUserId,
        DateTime correctedAtUtc,
        CancellationToken cancellationToken);
}
