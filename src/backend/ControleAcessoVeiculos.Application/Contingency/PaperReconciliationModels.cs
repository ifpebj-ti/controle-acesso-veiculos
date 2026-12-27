using System.Text.Json.Serialization;
using ControleAcessoVeiculos.Application.AccessRecords;

namespace ControleAcessoVeiculos.Application.Contingency;

// Actor IDs, import time and review time are supplied by the server, never by these payloads.
/// <param name="ExitNotRecorded">
/// The person confirms that the sheet has no exit although the vehicle was registered again later.
/// </param>
public sealed record ImportPaperAccessCommand(
    Guid RequestKey,
    Guid IncidentId,
    int LineNumber,
    string PaperAuthorReference,
    DateTimeOffset ObservedEntryAt,
    DateTimeOffset? ObservedExitAt,
    string Justification,
    RegisterVehicleEntryCommand Entry,
    bool ExitNotRecorded = false);

public sealed record ReviewPaperAccessCommand(bool? Accept, string Reason);

public sealed record PaperImportData(
    Guid RequestKey,
    Guid IncidentId,
    int LineNumber,
    string PaperAuthorReference,
    DateTime ObservedEntryAtUtc,
    DateTime? ObservedExitAtUtc,
    string Justification,
    VehicleEntryData Entry)
{
    // This record is signed. The property is left out when false, so older lines keep their signature.
    [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingDefault)]
    public bool ExitNotRecorded { get; init; }
}

public sealed record PaperReconciliationReceipt(
    int AccessRecordId,
    string ReviewStatus,
    DateTime ImportedAtUtc);

public enum PaperReconciliationStatus
{
    Success,
    Invalid,
    Forbidden,
    NotFound,
    Conflict
}

// The receipt is canonical: a replay must return the original import time and identity.
public sealed record PaperReconciliationResult(
    PaperReconciliationStatus Status,
    PaperReconciliationReceipt? Receipt = null,
    string? Code = null,
    IReadOnlyDictionary<string, string[]>? Errors = null);


public sealed record RegisterPaperIncidentCommand(
    Guid IncidentId, string PaperReference, DateTimeOffset StartedAt, DateTimeOffset EndedAt);

/// <param name="LastLineNumber">Highest line typed by anyone. Null while the sheet has no line.</param>
public sealed record PaperIncidentRecord(
    Guid IncidentId, string PaperReference, DateTime StartedAtUtc, DateTime EndedAtUtc,
    int CreatedById, DateTime CreatedAtUtc, int? LastLineNumber = null);

/// <summary>
/// One line of the queue. Times, paper author, justification and PaperVehicleType are the typed values. The other
/// facts are read from the access and its registers, which may differ from what was typed:
/// CorrectedFields names the access fields changed later, VehicleType is the type stored for the
/// vehicle and EventAuthorizationName is the current name of the event.
/// The driver document is never part of the queue.
/// </summary>
/// <param name="ReviewedByName">Only for the profiles that read the whole queue.</param>
/// <param name="CorrectedFields">Any of categoryName, objective and observation.</param>
/// <param name="PaperVehicleType">
/// Type typed from the sheet. Null when it was not typed and in every line typed before it was kept.
/// </param>
public sealed record PaperReconciliationItem(
    int AccessRecordId, Guid IncidentId, int LineNumber, string PaperAuthorReference,
    int ImportedById, DateTime ObservedEntryAtUtc, DateTime? ObservedExitAtUtc,
    DateTime ImportedAtUtc, string Justification, string ReviewStatus,
    int? ReviewedById, DateTime? ReviewedAtUtc, string? ReviewReason,
    string Plate, string DriverName,
    string PaperReference, string CategoryName, string Objective, string? VehicleType,
    string? Observation, string? EventAuthorizationName,
    string ImportedByName, string? ReviewedByName, IReadOnlyList<string> CorrectedFields,
    string? PaperVehicleType);

/// <summary>Someone who may have written the sheet. Only what the typist needs to recognize the person.</summary>
public sealed record PaperAuthor(string Name, string Profile);

public sealed record PaperReconciliationPage(
    IReadOnlyList<PaperReconciliationItem> Items, int TotalCount, int Page, int PageSize);

public interface IPaperReconciliationCatalog
{
    Task<PaperIncidentRecord?> RegisterIncidentAsync(RegisterPaperIncidentCommand command,
        int actorUserId, DateTime createdAtUtc, CancellationToken ct);
    Task<IReadOnlyList<PaperIncidentRecord>> ListIncidentsAsync(int page, int pageSize, CancellationToken ct);
    /// <summary>People of the gatehouse with an active account, in alphabetical order.</summary>
    Task<IReadOnlyList<PaperAuthor>> ListAuthorsAsync(CancellationToken ct);
    /// <param name="importedById">Restricts the queue to the lines typed by one operator.</param>
    /// <param name="incidentId">Restricts the queue to one sheet, in the order of its lines.</param>
    Task<PaperReconciliationPage> SearchAsync(string? status, int? importedById, Guid? incidentId,
        int page, int pageSize, CancellationToken ct);
}
