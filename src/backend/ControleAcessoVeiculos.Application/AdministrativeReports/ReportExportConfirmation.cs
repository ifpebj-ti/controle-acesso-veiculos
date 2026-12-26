namespace ControleAcessoVeiculos.Application.AdministrativeReports;

public sealed record ReportExportSession(int UserId, int CredentialVersion, Guid SessionFamilyId);

// Criteria is already validated and normalized, so record equality compares the exact export.
public sealed record ReportExportRequest(string ReportType, AdministrativeReportCriteria Criteria);

public enum ReportExportConfirmationState
{
    None,
    Pending,
    Confirmed,
    Expired,
    Cancelled,
    WrongAccount,
    Failed
}

public sealed record ReportExportConfirmation(
    string Id,
    ReportExportSession Session,
    ReportExportRequest Request,
    ReportExportConfirmationState State,
    DateTime ExpiresAtUtc,
    bool Answered = false);

public sealed record ReportExportAccount(string Name, bool UsesGoogle, string? GoogleSubject);
