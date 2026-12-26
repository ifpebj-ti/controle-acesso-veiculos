namespace ControleAcessoVeiculos.Application.AdministrativeReports;

public interface IAdministrativeReportExportSecurity
{
    Task<AdministrativeReportExportConfirmation> ConfirmLocalPasswordAsync(
        int actorUserId,
        int credentialVersion,
        string password,
        CancellationToken cancellationToken);
}
