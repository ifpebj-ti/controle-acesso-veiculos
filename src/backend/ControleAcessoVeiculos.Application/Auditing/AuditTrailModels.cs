using ControleAcessoVeiculos.Domain.Enums;

namespace ControleAcessoVeiculos.Application.Auditing;

public sealed record SearchAuditTrailCommand(
    DateTimeOffset? FromUtc = null,
    DateTimeOffset? ToUtc = null,
    string? Action = null,
    string? Entity = null,
    int? RecordId = null,
    int? ActorUserId = null,
    bool? SystemOnly = null,
    int Page = 1,
    int PageSize = 25);

public enum AuditTrailScope
{
    Operational,
    Complete
}

public sealed record AuditTrailSearchCriteria(
    AuditTrailScope Scope,
    DateTime FromUtc,
    DateTime ToUtc,
    TipoAcaoAuditoria? Action,
    string? Entity,
    int? RecordId,
    int? ActorUserId,
    bool? SystemOnly,
    int Page,
    int PageSize);

public sealed record AuditTrailRecord(
    int Id,
    DateTime OccurredAtUtc,
    string Action,
    string Entity,
    int RecordId,
    int? ActorUserId,
    string? Details,
    string? PreviousStateJson,
    string? NewStateJson)
{
    /// <summary>Current name of the account that acted, even when it is deactivated.</summary>
    public string? ActorName { get; init; }

    /// <summary>Current profile of that account, not the one it had when it acted.</summary>
    public string? ActorProfile { get; init; }

    public AuditTrailSubject? Subject { get; init; }

    public AuditTrailReport? Report { get; init; }
}

/// <summary>Vehicle, person, event, account or sheet of the record, with its current values.</summary>
public sealed record AuditTrailSubject(string? Plate, string? Name);

/// <summary>Kind and result of a report action. It never carries the filters.</summary>
public sealed record AuditTrailReport(string Operation, string ReportType, string Result);

public sealed record PagedAuditTrailResult(
    IReadOnlyList<AuditTrailRecord> Items,
    int Page,
    int PageSize,
    int TotalCount,
    int TotalPages);

public enum SearchAuditTrailStatus
{
    Success,
    Invalid
}

public sealed record SearchAuditTrailResult(
    SearchAuditTrailStatus Status,
    PagedAuditTrailResult? Result,
    IReadOnlyDictionary<string, string[]> Errors);
