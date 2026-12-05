namespace ControleAcessoVeiculos.Application.AdministrativeReports;

public interface IAdministrativeReportPdfRenderer
{
    byte[] RenderVehicleMovements(
        AdministrativeReportExport<VehicleMovementReportItem> report);

    byte[] RenderInstitutionalFleet(
        AdministrativeReportExport<InstitutionalFleetReportItem> report);
}

public sealed class AdministrativeReportRenderingException()
    : Exception("The PDF renderer could not generate the report.");
