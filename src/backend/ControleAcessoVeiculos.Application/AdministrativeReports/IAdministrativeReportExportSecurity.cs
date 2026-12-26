namespace ControleAcessoVeiculos.Application.AdministrativeReports;

public interface IAdministrativeReportExportSecurity
{
    Task<AdministrativeReportExportConfirmation> ConfirmLocalPasswordAsync(
        int actorUserId,
        int credentialVersion,
        string password,
        CancellationToken cancellationToken);

    // Null when the account, profile, credential version or session is no longer valid.
    Task<ReportExportAccount?> FindAccountAsync(
        ReportExportSession session,
        CancellationToken cancellationToken);

    Task<AdministrativeReportExportConfirmation> ConsumeGoogleConfirmationAsync(
        ReportExportSession session,
        ReportExportRequest request,
        CancellationToken cancellationToken);
}
