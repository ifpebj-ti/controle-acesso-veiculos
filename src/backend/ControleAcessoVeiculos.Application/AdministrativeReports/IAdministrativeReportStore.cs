namespace ControleAcessoVeiculos.Application.AdministrativeReports;

public interface IAdministrativeReportStore
{
    Task<PagedAdministrativeReport<VehicleMovementReportItem>> SearchVehicleMovementsAsync(
        AdministrativeReportCriteria criteria,
        string timeZoneId,
        CancellationToken cancellationToken);

    Task<PagedAdministrativeReport<VehicleMovementExportItem>> LoadVehicleMovementExportAsync(
        AdministrativeReportCriteria criteria,
        string timeZoneId,
        CancellationToken cancellationToken);

    Task<PagedAdministrativeReport<InstitutionalFleetReportItem>> SearchInstitutionalFleetAsync(
        AdministrativeReportCriteria criteria,
        string timeZoneId,
        CancellationToken cancellationToken);

    Task RecordConsultationAsync(
        int actorUserId,
        string reportType,
        DateOnly from,
        DateOnly to,
        bool succeeded,
        CancellationToken cancellationToken);

    Task<bool> TryRecordExportConfirmationAsync(
        int actorUserId,
        string reportType,
        ReportExportConfirmationState outcome,
        CancellationToken cancellationToken);

    Task<bool> TryRecordExportAsync(
        int actorUserId,
        string reportType,
        DateOnly from,
        DateOnly to,
        bool succeeded,
        CancellationToken cancellationToken);
}
