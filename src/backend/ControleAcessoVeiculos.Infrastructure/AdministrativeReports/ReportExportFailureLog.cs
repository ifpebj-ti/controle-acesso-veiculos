using ControleAcessoVeiculos.Application.AdministrativeReports;
using Microsoft.Extensions.Logging;

namespace ControleAcessoVeiculos.Infrastructure.AdministrativeReports;

public sealed class ReportExportFailureLog(ILogger<ReportExportFailureLog> logger) : IReportExportFailureLog
{
    public void GenerationFailed(string reportType, string causes) =>
        logger.LogWarning("Report {ReportType} could not be generated: {ExceptionTypes}", reportType, causes);
}
