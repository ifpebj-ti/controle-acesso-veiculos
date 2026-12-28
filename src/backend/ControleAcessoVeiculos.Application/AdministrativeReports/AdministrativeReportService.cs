using ControleAcessoVeiculos.Application.Diagnostics;
using ControleAcessoVeiculos.Domain.Enums;

namespace ControleAcessoVeiculos.Application.AdministrativeReports;

public sealed class AdministrativeReportService(
    IAdministrativeReportStore store,
    IAdministrativeReportExportSecurity exportSecurity,
    IAdministrativeReportPdfRenderer pdfRenderer,
    IReportExportFailureLog failureLog,
    TimeZoneInfo institutionalTimeZone,
    TimeProvider timeProvider)
{
    private const int MaximumExportRecords = 1000;

    public async Task<AdministrativeReportResult<VehicleMovementReportItem>>
        SearchVehicleMovementsAsync(
            VehicleMovementReportQuery query,
            int actorUserId,
            CancellationToken cancellationToken)
    {
        var (criteria, errors) = Validate(
            query.From,
            query.To,
            query.Plate,
            query.DriverName,
            query.CategoryName,
            null,
            query.Status,
            query.Page,
            query.PageSize);

        errors = ValidateStatus<StatusRegistroAcesso>(query.Status, errors);

        if (criteria is null || errors.Count > 0)
        {
            return new(AdministrativeReportStatus.Invalid, null, errors);
        }

        var report = await store.SearchVehicleMovementsAsync(
            criteria,
            institutionalTimeZone.Id,
            cancellationToken);
        await store.RecordConsultationAsync(
            actorUserId,
            "VehicleMovements",
            query.From,
            query.To,
            true,
            cancellationToken);

        return new(AdministrativeReportStatus.Success, report, errors);
    }

    public async Task<AdministrativeReportResult<InstitutionalFleetReportItem>>
        SearchInstitutionalFleetAsync(
            InstitutionalFleetReportQuery query,
            int actorUserId,
            CancellationToken cancellationToken)
    {
        var (criteria, errors) = Validate(
            query.From,
            query.To,
            query.Plate,
            query.DriverName,
            null,
            query.VehicleIdentification,
            query.Status,
            query.Page,
            query.PageSize);

        errors = ValidateStatus<StatusUsoVeiculoInstitucional>(query.Status, errors);

        if (criteria is null || errors.Count > 0)
        {
            return new(AdministrativeReportStatus.Invalid, null, errors);
        }

        var report = await store.SearchInstitutionalFleetAsync(
            criteria,
            institutionalTimeZone.Id,
            cancellationToken);
        await store.RecordConsultationAsync(
            actorUserId,
            "InstitutionalFleet",
            query.From,
            query.To,
            true,
            cancellationToken);

        return new(AdministrativeReportStatus.Success, report, errors);
    }

    public (ReportExportRequest? Request, IReadOnlyDictionary<string, string[]> Errors)
        PrepareVehicleMovementExport(VehicleMovementReportQuery query) =>
        PrepareExport("VehicleMovements", query.From, query.To, query.Plate, query.DriverName,
            query.CategoryName, null, query.Status);

    public (ReportExportRequest? Request, IReadOnlyDictionary<string, string[]> Errors)
        PrepareInstitutionalFleetExport(InstitutionalFleetReportQuery query) =>
        PrepareExport("InstitutionalFleet", query.From, query.To, query.Plate, query.DriverName,
            null, query.VehicleIdentification, query.Status);

    // Lets the person correct the period before leaving for Google. The export checks it again.
    public async Task<IReadOnlyDictionary<string, string[]>> CheckExportSizeAsync(
        ReportExportRequest request,
        CancellationToken cancellationToken)
    {
        var criteria = request.Criteria with { PageSize = 1 };
        var totalCount = request.ReportType == "VehicleMovements"
            ? (await store.SearchVehicleMovementsAsync(
                criteria, institutionalTimeZone.Id, cancellationToken)).TotalCount
            : (await store.SearchInstitutionalFleetAsync(
                criteria, institutionalTimeZone.Id, cancellationToken)).TotalCount;
        return totalCount > MaximumExportRecords ? TooLargeErrors() : new Dictionary<string, string[]>();
    }

    public Task<AdministrativeReportExportResult> ExportVehicleMovementsAsync(
        VehicleMovementReportQuery query,
        ReportExportSession session,
        string? currentPassword,
        CancellationToken cancellationToken) =>
        ExportAsync(
            query.From,
            query.To,
            query.Plate,
            query.DriverName,
            query.CategoryName,
            null,
            query.Status,
            session,
            currentPassword,
            "VehicleMovements",
            async criteria =>
            {
                var page = await store.LoadVehicleMovementExportAsync(
                    criteria,
                    institutionalTimeZone.Id,
                    cancellationToken);
                return (page.TotalCount, (IReadOnlyList<VehicleMovementExportItem>)page.Items);
            },
            (items, totalCount, actorName, filters) =>
            {
                var export = new AdministrativeReportExport<VehicleMovementExportItem>(
                    items,
                    totalCount,
                    query.From,
                    query.To,
                    institutionalTimeZone.Id,
                    timeProvider.GetUtcNow().UtcDateTime,
                    actorName,
                    filters);
                return new GeneratedAdministrativeReport(
                    pdfRenderer.RenderVehicleMovements(export),
                    $"movimentacoes-veiculos-{query.From:yyyy-MM-dd}-a-{query.To:yyyy-MM-dd}.pdf");
            },
            cancellationToken);

    public Task<AdministrativeReportExportResult> ExportInstitutionalFleetAsync(
        InstitutionalFleetReportQuery query,
        ReportExportSession session,
        string? currentPassword,
        CancellationToken cancellationToken) =>
        ExportAsync(
            query.From,
            query.To,
            query.Plate,
            query.DriverName,
            null,
            query.VehicleIdentification,
            query.Status,
            session,
            currentPassword,
            "InstitutionalFleet",
            async criteria =>
            {
                var page = await store.SearchInstitutionalFleetAsync(
                    criteria,
                    institutionalTimeZone.Id,
                    cancellationToken);
                return (page.TotalCount, (IReadOnlyList<InstitutionalFleetReportItem>)page.Items);
            },
            (items, totalCount, actorName, filters) =>
            {
                var export = new AdministrativeReportExport<InstitutionalFleetReportItem>(
                    items,
                    totalCount,
                    query.From,
                    query.To,
                    institutionalTimeZone.Id,
                    timeProvider.GetUtcNow().UtcDateTime,
                    actorName,
                    filters);
                return new GeneratedAdministrativeReport(
                    pdfRenderer.RenderInstitutionalFleet(export),
                    $"utilizacoes-frota-{query.From:yyyy-MM-dd}-a-{query.To:yyyy-MM-dd}.pdf");
            },
            cancellationToken);

    private async Task<AdministrativeReportExportResult> ExportAsync<TItem>(
        DateOnly from,
        DateOnly to,
        string? plate,
        string? driverName,
        string? categoryName,
        string? vehicleIdentification,
        string? status,
        ReportExportSession session,
        string? currentPassword,
        string reportType,
        Func<AdministrativeReportCriteria,
            Task<(int TotalCount, IReadOnlyList<TItem> Items)>> load,
        Func<IReadOnlyList<TItem>, int, string, IReadOnlyDictionary<string, string?>,
            GeneratedAdministrativeReport> render,
        CancellationToken cancellationToken)
    {
        var (request, errors) = PrepareExport(
            reportType,
            from,
            to,
            plate,
            driverName,
            categoryName,
            vehicleIdentification,
            status);
        if (request is null)
        {
            return AdministrativeReportExportResult.Failure(
                AdministrativeReportExportStatus.Invalid,
                errors);
        }

        if (currentPassword?.Length > 1024)
        {
            return PasswordRequired();
        }

        var criteria = request.Criteria;
        var actorUserId = session.UserId;
        var confirmation = string.IsNullOrWhiteSpace(currentPassword)
            ? await exportSecurity.ConsumeGoogleConfirmationAsync(session, request, cancellationToken)
            : await exportSecurity.ConfirmLocalPasswordAsync(
                actorUserId,
                session.CredentialVersion,
                currentPassword,
                cancellationToken);
        if (confirmation.Status == AdministrativeReportExportConfirmationStatus.PasswordRequired)
        {
            return PasswordRequired();
        }

        if (confirmation.Status != AdministrativeReportExportConfirmationStatus.Success ||
            string.IsNullOrWhiteSpace(confirmation.ActorName))
        {
            await store.TryRecordExportAsync(
                actorUserId,
                reportType,
                from,
                to,
                false,
                cancellationToken);
            return confirmation.RetryAfter is { } retryAfter
                ? AdministrativeReportExportResult.Throttled(retryAfter)
                : AdministrativeReportExportResult.Failure(
                    AdministrativeReportExportStatus.Unauthorized) with
                {
                    GoogleState = confirmation.GoogleState
                };
        }

        var result = AdministrativeReportExportResult.Failure(
            AdministrativeReportExportStatus.GenerationFailed);
        var auditRecorded = false;
        try
        {
            result = await PrepareExportAsync();
        }
        finally
        {
            if (!cancellationToken.IsCancellationRequested)
            {
                auditRecorded = await store.TryRecordExportAsync(
                    actorUserId,
                    reportType,
                    from,
                    to,
                    result.Status == AdministrativeReportExportStatus.Success,
                    cancellationToken);
            }
        }

        cancellationToken.ThrowIfCancellationRequested();
        return auditRecorded ? result : AdministrativeReportExportResult.Failure(
            AdministrativeReportExportStatus.GenerationFailed);

        async Task<AdministrativeReportExportResult> PrepareExportAsync()
        {
            int totalCount;
            IReadOnlyList<TItem> items;
            try
            {
                (totalCount, items) = await load(criteria);
            }
            catch (Exception exception) when (DatabaseFailure.IsCauseOf(exception))
            {
                failureLog.GenerationFailed(reportType, ExceptionDescription.Causes(exception));
                return AdministrativeReportExportResult.Failure(
                    AdministrativeReportExportStatus.GenerationFailed);
            }

            if (totalCount > MaximumExportRecords)
            {
                return AdministrativeReportExportResult.Failure(
                    AdministrativeReportExportStatus.TooLarge,
                    TooLargeErrors());
            }

            var filters = new Dictionary<string, string?>
            {
                ["plate"] = Normalize(plate),
                ["driverName"] = Normalize(driverName),
                ["categoryName"] = Normalize(categoryName),
                ["vehicleIdentification"] = Normalize(vehicleIdentification),
                ["status"] = Normalize(status)
            };

            try
            {
                return AdministrativeReportExportResult.Success(
                    render(items, totalCount, confirmation.ActorName, filters));
            }
            catch (AdministrativeReportRenderingException exception)
            {
                failureLog.GenerationFailed(reportType, exception.Causes);
                return AdministrativeReportExportResult.Failure(
                    AdministrativeReportExportStatus.GenerationFailed);
            }
        }
    }

    private static AdministrativeReportExportResult PasswordRequired() =>
        AdministrativeReportExportResult.Failure(
            AdministrativeReportExportStatus.Invalid,
            new Dictionary<string, string[]>
            {
                ["currentPassword"] = ["A confirmação da senha atual é obrigatória."]
            });

    private static Dictionary<string, string[]> TooLargeErrors() => new()
    {
        ["report"] =
        [$"A exportação deve conter no máximo {MaximumExportRecords} registros. Reduza o período ou aplique filtros."]
    };

    private (ReportExportRequest? Request, IReadOnlyDictionary<string, string[]> Errors) PrepareExport(
        string reportType,
        DateOnly from,
        DateOnly to,
        string? plate,
        string? driverName,
        string? categoryName,
        string? vehicleIdentification,
        string? status)
    {
        var (criteria, errors) = Validate(
            from,
            to,
            plate,
            driverName,
            categoryName,
            vehicleIdentification,
            status,
            1,
            MaximumExportRecords,
            MaximumExportRecords);
        errors = reportType == "VehicleMovements"
            ? ValidateStatus<StatusRegistroAcesso>(status, errors)
            : ValidateStatus<StatusUsoVeiculoInstitucional>(status, errors);

        return criteria is null || errors.Count > 0
            ? (null, errors)
            : (new ReportExportRequest(reportType, criteria), errors);
    }

    private (AdministrativeReportCriteria? Criteria,
        IReadOnlyDictionary<string, string[]> Errors) Validate(
        DateOnly from,
        DateOnly to,
        string? plate,
        string? driverName,
        string? categoryName,
        string? vehicleIdentification,
        string? status,
        int page,
        int pageSize,
        int maximumPageSize = 100)
    {
        var errors = new Dictionary<string, string[]>();

        if (to < from)
        {
            errors["period"] = ["A data final não pode ser anterior à data inicial."];
        }
        else if (to.DayNumber - from.DayNumber + 1 > 31)
        {
            errors["period"] = ["O período detalhado deve ter no máximo 31 dias."];
        }
        else if (to == DateOnly.MaxValue)
        {
            errors["period"] = ["A data final informada está fora do intervalo permitido."];
        }

        if (page < 1)
        {
            errors["page"] = ["A página deve ser maior que zero."];
        }
        else if (page - 1 > int.MaxValue / Math.Max(pageSize, 1))
        {
            errors["page"] = ["A página informada está fora do intervalo permitido."];
        }

        if (pageSize < 1 || pageSize > maximumPageSize)
        {
            errors["pageSize"] =
                [$"O tamanho da página deve estar entre 1 e {maximumPageSize}."];
        }

        ValidateFilter(errors, "plate", plate, 10);
        ValidateFilter(errors, "driverName", driverName, 200);
        ValidateFilter(errors, "categoryName", categoryName, 100);
        ValidateFilter(errors, "vehicleIdentification", vehicleIdentification, 100);
        ValidateFilter(errors, "status", status, 30);

        if (errors.Count > 0)
        {
            return (null, errors);
        }

        var fromLocal = from.ToDateTime(TimeOnly.MinValue, DateTimeKind.Unspecified);
        var toExclusiveLocal = to.AddDays(1)
            .ToDateTime(TimeOnly.MinValue, DateTimeKind.Unspecified);

        return (new(
            from,
            to,
            TimeZoneInfo.ConvertTimeToUtc(fromLocal, institutionalTimeZone),
            TimeZoneInfo.ConvertTimeToUtc(toExclusiveLocal, institutionalTimeZone),
            NormalizePlate(plate),
            Normalize(driverName),
            Normalize(categoryName),
            Normalize(vehicleIdentification),
            Normalize(status),
            page,
            pageSize), errors);
    }

    private static void ValidateFilter(
        IDictionary<string, string[]> errors,
        string field,
        string? value,
        int maximumLength)
    {
        if (value?.Trim().Length > maximumLength)
        {
            errors[field] = [$"O filtro deve ter no máximo {maximumLength} caracteres."];
        }
    }

    /// <summary>Plates are stored without separators, and the screens show the older format with one.</summary>
    private static string? NormalizePlate(string? value)
    {
        var plate = Normalize(value);
        var compact = plate?.Replace("-", string.Empty, StringComparison.Ordinal)
            .Replace(" ", string.Empty, StringComparison.Ordinal);
        return string.IsNullOrEmpty(compact) ? plate : compact;
    }

    private static string? Normalize(string? value) =>
        string.IsNullOrWhiteSpace(value) ? null : value.Trim();

    private static IReadOnlyDictionary<string, string[]> ValidateStatus<TStatus>(
        string? status,
        IReadOnlyDictionary<string, string[]> currentErrors)
        where TStatus : struct, Enum
    {
        if (string.IsNullOrWhiteSpace(status) ||
            Enum.GetNames<TStatus>().Contains(status.Trim(), StringComparer.OrdinalIgnoreCase))
        {
            return currentErrors;
        }

        var errors = new Dictionary<string, string[]>(currentErrors)
        {
            ["status"] = ["A situação informada não é reconhecida."]
        };
        return errors;
    }
}
