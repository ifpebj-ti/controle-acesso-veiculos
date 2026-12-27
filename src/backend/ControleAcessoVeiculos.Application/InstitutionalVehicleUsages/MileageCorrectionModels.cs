namespace ControleAcessoVeiculos.Application.InstitutionalVehicleUsages;

// DepartureMileage is nullable so that a missing value is rejected instead of read as zero.
public sealed record MileageCorrectionValues(int? DepartureMileage, int? ReturnMileage);

public sealed record SubmitMileageCorrectionCommand(
    Guid RequestKey,
    MileageCorrectionValues Original,
    MileageCorrectionValues Proposed,
    string Justification);

public sealed record MileageCorrectionRecord(
    int Id,
    int UsageId,
    string? Plate,
    string? VehicleIdentification,
    string DriverName,
    Guid RequestKey,
    string Status,
    int RequestedByUserId,
    DateTime RequestedAtUtc,
    MileageCorrectionValues Original,
    MileageCorrectionValues Proposed,
    MileageCorrectionValues Current,
    string Justification,
    int? DecidedByUserId,
    DateTime? DecidedAtUtc,
    string? DecisionReason,
    string? RequestedByName = null,
    string? DecidedByName = null);

public sealed record MileageCorrectionPage(
    IReadOnlyList<MileageCorrectionRecord> Items,
    int Page,
    int PageSize,
    int TotalCount,
    int TotalPages);

public enum MileageCorrectionStatus
{
    Success,
    Created,
    Invalid,
    NotFound,
    Forbidden,
    RequestKeyReused,
    AlreadyPending,
    BaseChanged,
    AlreadyDecided
}

public sealed record MileageCorrectionResult(
    MileageCorrectionStatus Status,
    MileageCorrectionRecord? Request = null,
    IReadOnlyDictionary<string, string[]>? Errors = null);
