namespace ControleAcessoVeiculos.Application.VehicleTypes;

public sealed record CorrectVehicleTypeCommand(
    string? CurrentVehicleType,
    string? VehicleType,
    string? Reason);

public sealed record VehicleTypeRecord(int VehicleId, string VehicleType);

public enum VehicleTypeCorrectionStoreStatus
{
    Success,
    NotFound,
    FleetVehicle,
    StaleType,
    OccupiesTypeQuota
}

public enum VehicleTypeCorrectionStatus
{
    Success,
    Invalid,
    NotFound,
    Conflict
}

public sealed record VehicleTypeCorrectionResult(
    VehicleTypeCorrectionStatus Status,
    VehicleTypeRecord? Vehicle,
    IReadOnlyDictionary<string, string[]> Errors,
    string? Code = null);
