namespace ControleAcessoVeiculos.Application.InstitutionalVehicles;

public sealed record CreateInstitutionalVehicleCommand(
    string? Plate,
    string? Identification,
    string? VehicleType = null,
    string? Brand = null,
    string? Model = null,
    string? Color = null,
    int? Year = null,
    bool ConfirmFleetTransfer = false);

public sealed record UpdateInstitutionalVehicleCommand(
    string? Plate,
    string? Identification,
    string? VehicleType = null,
    string? Brand = null,
    string? Model = null,
    string? Color = null,
    int? Year = null,
    DateTimeOffset? ExpectedVersionUtc = null);

public sealed record InstitutionalVehicleData(
    string? Plate,
    string? Identification,
    string? VehicleType,
    string? Brand,
    string? Model,
    string? Color,
    int? Year);

public sealed record InstitutionalVehicleRecord(
    int Id,
    string? Plate,
    string? Identification,
    string? VehicleType,
    string? Brand,
    string? Model,
    string? Color,
    int? Year,
    DateTime CreatedAtUtc,
    int? LastReturnMileage = null,
    DateTime? UpdatedAtUtc = null);

public enum CreateInstitutionalVehicleStatus
{
    Success,
    Invalid,
    Conflict
}

public sealed record CreateInstitutionalVehicleResult(
    CreateInstitutionalVehicleStatus Status,
    InstitutionalVehicleRecord? Vehicle,
    IReadOnlyDictionary<string, string[]> Errors,
    string? Code = null)
{
    public static CreateInstitutionalVehicleResult Success(
        InstitutionalVehicleRecord vehicle) =>
        new(
            CreateInstitutionalVehicleStatus.Success,
            vehicle,
            new Dictionary<string, string[]>());

    public static CreateInstitutionalVehicleResult Invalid(
        IReadOnlyDictionary<string, string[]> errors) =>
        new(CreateInstitutionalVehicleStatus.Invalid, null, errors);

    public static CreateInstitutionalVehicleResult Conflict(
        string field = "vehicle",
        string message = "Já existe um veículo com a placa ou identificação informada.",
        string code = ConflictCodes.VehicleIdentityAlreadyExists) =>
        new(
            CreateInstitutionalVehicleStatus.Conflict,
            null,
            new Dictionary<string, string[]> { [field] = [message] },
            code);
}

public enum InstitutionalVehicleStoreRegistrationStatus
{
    Success,
    Conflict,
    InactiveFleetVehicle,
    TransferNotConfirmed,
    OpenAccess,
    LinkedToCampusDriver
}

public sealed record InstitutionalVehicleStoreRegistration(
    InstitutionalVehicleStoreRegistrationStatus Status,
    InstitutionalVehicleRecord? Vehicle);

public enum UpdateInstitutionalVehicleStatus
{
    Success,
    Invalid,
    NotFound,
    Conflict
}

public sealed record UpdateInstitutionalVehicleResult(
    UpdateInstitutionalVehicleStatus Status,
    InstitutionalVehicleRecord? Vehicle,
    IReadOnlyDictionary<string, string[]> Errors,
    string? Code = null);

public enum InstitutionalVehicleStoreUpdateStatus
{
    Success,
    NotFound,
    Conflict,
    ReferencedIdentity,
    OutdatedVersion
}

public sealed record InstitutionalVehicleStoreUpdate(
    InstitutionalVehicleStoreUpdateStatus Status,
    InstitutionalVehicleRecord? Vehicle);

public enum ChangeInstitutionalVehicleStateStatus
{
    Success,
    Invalid,
    NotFound,
    Conflict
}

public sealed record ChangeInstitutionalVehicleStateResult(
    ChangeInstitutionalVehicleStateStatus Status,
    IReadOnlyDictionary<string, string[]> Errors);

public enum InstitutionalVehicleStoreStateStatus
{
    Success,
    NotFound,
    Conflict
}
