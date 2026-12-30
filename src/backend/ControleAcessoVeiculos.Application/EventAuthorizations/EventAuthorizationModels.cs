using ControleAcessoVeiculos.Domain.Enums;

namespace ControleAcessoVeiculos.Application.EventAuthorizations;

public sealed record EventVehicleRuleInput(
    string? VehicleType,
    int Quantity,
    string? Plate = null);

public sealed record CreateEventAuthorizationCommand(
    string? Name,
    string? Responsible,
    string? ResponsibleContact,
    DateTimeOffset StartsAtUtc,
    DateTimeOffset EndsAtUtc,
    string? Area,
    bool OvernightAllowed,
    string? ParkingLocation,
    IReadOnlyList<EventVehicleRuleInput?>? VehicleRules,
    string? Notes = null,
    string? ResponsibleEmail = null,
    string? ResponsiblePhone = null,
    Guid? RequestKey = null);

public sealed record UpdateEventAuthorizationCommand(
    string? Name,
    string? Responsible,
    string? ResponsibleContact,
    DateTimeOffset StartsAtUtc,
    DateTimeOffset EndsAtUtc,
    string? Area,
    bool OvernightAllowed,
    string? ParkingLocation,
    IReadOnlyList<EventVehicleRuleInput?>? VehicleRules,
    string? Notes = null,
    string? ResponsibleEmail = null,
    string? ResponsiblePhone = null,
    DateTimeOffset? ExpectedVersionUtc = null);

public sealed record EventVehicleRuleData(
    string VehicleType,
    int Quantity,
    string? Plate);

/// <param name="LegacyContact">Single contact sent by clients that do not know e-mail and phone; null otherwise.</param>
/// <param name="ExpectedVersionUtc">Last change the editor saw, in microseconds; null skips the check.</param>
/// <param name="RequestKey">Identifies one creation, so its repetition is not stored again; null skips the check.</param>
public sealed record EventAuthorizationData(
    string Name,
    string Responsible,
    string? LegacyContact,
    string? ResponsibleEmail,
    string? ResponsiblePhone,
    DateTime StartsAtUtc,
    DateTime EndsAtUtc,
    string Area,
    bool OvernightAllowed,
    LocalEstacionamentoEvento ParkingLocation,
    string? Notes,
    IReadOnlyList<EventVehicleRuleData> VehicleRules,
    DateTime? ExpectedVersionUtc = null,
    Guid? RequestKey = null);

/// <param name="ConsumedQuantity">Every entry ever linked to the rule; kept for existing clients, equal to TotalEntries.</param>
/// <param name="RemainingQuantity">Free slots now: Quantity minus PresentQuantity, never negative.</param>
/// <param name="PresentQuantity">Vehicles with an open access linked to the rule.</param>
/// <param name="TotalEntries">Every entry linked to the rule, including repeated ones.</param>
public sealed record EventVehicleRuleRecord(
    int Id,
    string VehicleType,
    int Quantity,
    string? Plate,
    int ConsumedQuantity,
    int RemainingQuantity,
    int PresentQuantity,
    int TotalEntries);

public sealed record EventAuthorizationRecord(
    int Id,
    string Name,
    string Responsible,
    string? ResponsibleContact,
    string? ResponsibleEmail,
    string? ResponsiblePhone,
    DateTime StartsAtUtc,
    DateTime EndsAtUtc,
    string Area,
    bool OvernightAllowed,
    string ParkingLocation,
    string? Notes,
    bool Active,
    int CreatedById,
    DateTime CreatedAtUtc,
    int? UpdatedById,
    DateTime? UpdatedAtUtc,
    IReadOnlyList<EventVehicleRuleRecord> VehicleRules);

public sealed record SearchEventAuthorizationsCommand(
    DateTimeOffset? FromUtc = null,
    DateTimeOffset? ToUtc = null,
    string? Name = null,
    bool? Active = true,
    int Page = 1,
    int PageSize = 25);

public sealed record EventAuthorizationSearchCriteria(
    DateTime FromUtc,
    DateTime ToUtc,
    string? Name,
    bool? Active,
    int Page,
    int PageSize);

public sealed record PagedEventAuthorizations(
    IReadOnlyList<EventAuthorizationRecord> Items,
    int Page,
    int PageSize,
    int TotalCount,
    int TotalPages);

public enum EventAuthorizationOperationStatus
{
    Success,
    AlreadyCreated,
    Invalid,
    NotFound,
    Conflict
}

public sealed record EventAuthorizationOperationResult(
    EventAuthorizationOperationStatus Status,
    EventAuthorizationRecord? Event,
    IReadOnlyDictionary<string, string[]> Errors,
    string? Code = null);

public sealed record SearchEventAuthorizationsResult(
    EventAuthorizationOperationStatus Status,
    PagedEventAuthorizations? Result,
    IReadOnlyDictionary<string, string[]> Errors);

public enum EventAuthorizationStoreStatus
{
    Success,
    AlreadyCreated,
    Invalid,
    NotFound,
    Conflict
}

public sealed record EventAuthorizationStoreResult(
    EventAuthorizationStoreStatus Status,
    EventAuthorizationRecord? Event,
    IReadOnlyDictionary<string, string[]>? Errors = null,
    string? ConflictCode = null);
