namespace ControleAcessoVeiculos.Application.AdministrativeReports;

public interface IAdministrativeReportPdfRenderer
{
    byte[] RenderVehicleMovements(
        AdministrativeReportExport<VehicleMovementExportItem> report);

    byte[] RenderInstitutionalFleet(
        AdministrativeReportExport<InstitutionalFleetReportItem> report);
}

/// <param name="causes">Types only; the renderer exception itself can include fragments of the report.</param>
public sealed class AdministrativeReportRenderingException(string? causes = null)
    : Exception("The PDF renderer could not generate the report.")
{
    public string Causes { get; } = causes ?? nameof(AdministrativeReportRenderingException);
}
