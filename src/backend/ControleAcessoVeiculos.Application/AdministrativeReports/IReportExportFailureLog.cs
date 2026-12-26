namespace ControleAcessoVeiculos.Application.AdministrativeReports;

/// <summary>Records why an export was not delivered, since the person only receives a generic failure.</summary>
public interface IReportExportFailureLog
{
    /// <param name="causes">Types only, from <see cref="Diagnostics.ExceptionDescription"/>.</param>
    void GenerationFailed(string reportType, string causes);
}
