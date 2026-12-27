namespace ControleAcessoVeiculos.Application.AccessRecords;

public interface IVehicleAccessStore
{
    Task<VehicleAccessStoreRegistration> TryRegisterEntryAsync(
        VehicleEntryData entry,
        int actorUserId,
        DateTime entryAtUtc,
        int? exitDeadlineMinutes,
        CancellationToken cancellationToken);

    Task<IReadOnlyList<VehicleAccessRecord>> ListOpenAsync(
        CancellationToken cancellationToken);

    Task<PagedVehicleAccessResult> SearchAsync(
        VehicleAccessSearchCriteria criteria,
        CancellationToken cancellationToken);

    Task<VehicleAccessCorrectionStoreResult> TryCorrectAsync(
        int accessRecordId,
        VehicleAccessCorrectionData correction,
        int actorUserId,
        DateTime correctedAtUtc,
        CancellationToken cancellationToken);

    Task<ExtendExitDeadlineResult> TryExtendExitDeadlineAsync(
        int accessRecordId,
        int minutes,
        DateTime expectedExitDeadlineAtUtc,
        int actorUserId,
        DateTime extendedAtUtc,
        CancellationToken cancellationToken);

    Task<CloseVehicleAccessResult> TryCloseAsync(
        int accessRecordId,
        int actorUserId,
        DateTime exitAtUtc,
        CancellationToken cancellationToken);

    Task<CloseVehicleAccessResult> TryCloseExceptionallyAsync(
        int accessRecordId,
        ExceptionalVehicleAccessClosureData closure,
        int actorUserId,
        DateTime regularizedAtUtc,
        CancellationToken cancellationToken);
}
