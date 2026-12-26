using ControleAcessoVeiculos.API.Security;
using ControleAcessoVeiculos.Application.AdministrativeReports;
using Microsoft.Extensions.Options;

namespace ControleAcessoVeiculos.API.Endpoints;

public static class AdministrativeReportEndpoints
{
    public static IEndpointRouteBuilder MapAdministrativeReportEndpoints(
        this IEndpointRouteBuilder endpoints)
    {
        var group = endpoints.MapGroup("/reports")
            .RequireAuthorization(AuthorizationPolicies.ReviewAdministrativeReports)
            .WithTags("Administrative reports");

        group.MapGet("/vehicle-movements", SearchVehicleMovementsAsync)
            .WithName("SearchVehicleMovementReport")
            .WithSummary("Consulta o relatório de movimentações de veículos")
            .Produces<PagedAdministrativeReport<VehicleMovementReportItem>>()
            .ProducesValidationProblem()
            .Produces(StatusCodes.Status401Unauthorized)
            .Produces(StatusCodes.Status403Forbidden);

        group.MapGet("/institutional-fleet", SearchInstitutionalFleetAsync)
            .WithName("SearchInstitutionalFleetReport")
            .WithSummary("Consulta o relatório de utilizações da frota institucional")
            .Produces<PagedAdministrativeReport<InstitutionalFleetReportItem>>()
            .ProducesValidationProblem()
            .Produces(StatusCodes.Status401Unauthorized)
            .Produces(StatusCodes.Status403Forbidden);

        group.MapPost("/vehicle-movements/pdf", ExportVehicleMovementsAsync)
            .RequireRateLimiting(ApiRateLimiting.PasswordChangePolicy)
            .WithName("ExportVehicleMovementReportPdf")
            .WithSummary("Exporta o relatório de movimentações em PDF")
            .Produces(StatusCodes.Status200OK, contentType: "application/pdf")
            .ProducesValidationProblem()
            .Produces(StatusCodes.Status401Unauthorized)
            .ProducesProblem(StatusCodes.Status403Forbidden)
            .Produces(StatusCodes.Status429TooManyRequests)
            .ProducesProblem(StatusCodes.Status503ServiceUnavailable);

        group.MapPost("/institutional-fleet/pdf", ExportInstitutionalFleetAsync)
            .RequireRateLimiting(ApiRateLimiting.PasswordChangePolicy)
            .WithName("ExportInstitutionalFleetReportPdf")
            .WithSummary("Exporta o relatório de utilizações da frota em PDF")
            .Produces(StatusCodes.Status200OK, contentType: "application/pdf")
            .ProducesValidationProblem()
            .Produces(StatusCodes.Status401Unauthorized)
            .ProducesProblem(StatusCodes.Status403Forbidden)
            .Produces(StatusCodes.Status429TooManyRequests)
            .ProducesProblem(StatusCodes.Status503ServiceUnavailable);

        group.MapPost("/vehicle-movements/pdf/confirmation", ConfirmVehicleMovementsAsync)
            .WithName("StartVehicleMovementReportPdfConfirmation")
            .WithSummary("Inicia a confirmação Google do PDF de movimentações")
            .WithConfirmationResponses();

        group.MapPost("/institutional-fleet/pdf/confirmation", ConfirmInstitutionalFleetAsync)
            .WithName("StartInstitutionalFleetReportPdfConfirmation")
            .WithSummary("Inicia a confirmação Google do PDF de utilizações da frota")
            .WithConfirmationResponses();

        group.MapGet("/pdf-confirmation", GetConfirmationAsync)
            .WithName("GetReportPdfConfirmation")
            .WithSummary("Informa como a conta confirma exportações e a confirmação da sessão")
            .Produces<ReportExportConfirmationResponse>()
            .Produces(StatusCodes.Status401Unauthorized)
            .Produces(StatusCodes.Status403Forbidden);

        return endpoints;
    }

    private static async Task<IResult> SearchVehicleMovementsAsync(
        [AsParameters] VehicleMovementReportRequest request,
        AdministrativeReportService service,
        HttpContext httpContext,
        CancellationToken cancellationToken)
    {
        if (!AuthenticatedUser.TryGetId(httpContext.User, out var actorUserId))
        {
            return Results.Unauthorized();
        }

        var result = await service.SearchVehicleMovementsAsync(
            new(
                request.From,
                request.To,
                request.Plate,
                request.DriverName,
                request.CategoryName,
                request.Status,
                request.Page,
                request.PageSize),
            actorUserId,
            cancellationToken);

        return result.Status == AdministrativeReportStatus.Success
            ? Results.Ok(result.Report)
            : Results.ValidationProblem(result.Errors);
    }

    private static async Task<IResult> SearchInstitutionalFleetAsync(
        [AsParameters] InstitutionalFleetReportRequest request,
        AdministrativeReportService service,
        HttpContext httpContext,
        CancellationToken cancellationToken)
    {
        if (!AuthenticatedUser.TryGetId(httpContext.User, out var actorUserId))
        {
            return Results.Unauthorized();
        }

        var result = await service.SearchInstitutionalFleetAsync(
            new(
                request.From,
                request.To,
                request.Plate,
                request.VehicleIdentification,
                request.DriverName,
                request.Status,
                request.Page,
                request.PageSize),
            actorUserId,
            cancellationToken);

        return result.Status == AdministrativeReportStatus.Success
            ? Results.Ok(result.Report)
            : Results.ValidationProblem(result.Errors);
    }

    private static async Task<IResult> ExportVehicleMovementsAsync(
        VehicleMovementReportExportRequest request,
        AdministrativeReportService service,
        HttpContext httpContext,
        CancellationToken cancellationToken)
    {
        if (!AuthenticatedUser.TryGetReportExportSession(httpContext.User, out var session))
        {
            return Results.Unauthorized();
        }

        var result = await service.ExportVehicleMovementsAsync(
            new(
                request.From,
                request.To,
                request.Plate,
                request.DriverName,
                request.CategoryName,
                request.Status),
            session,
            request.CurrentPassword,
            cancellationToken);

        return ToExportResult(result, httpContext);
    }

    private static async Task<IResult> ExportInstitutionalFleetAsync(
        InstitutionalFleetReportExportRequest request,
        AdministrativeReportService service,
        HttpContext httpContext,
        CancellationToken cancellationToken)
    {
        if (!AuthenticatedUser.TryGetReportExportSession(httpContext.User, out var session))
        {
            return Results.Unauthorized();
        }

        var result = await service.ExportInstitutionalFleetAsync(
            new(
                request.From,
                request.To,
                request.Plate,
                request.VehicleIdentification,
                request.DriverName,
                request.Status),
            session,
            request.CurrentPassword,
            cancellationToken);

        return ToExportResult(result, httpContext);
    }

    private static RouteHandlerBuilder WithConfirmationResponses(this RouteHandlerBuilder builder) =>
        builder
            .RequireRateLimiting(ApiRateLimiting.PasswordChangePolicy)
            .Produces<ReportExportConfirmationStartResponse>()
            .ProducesValidationProblem()
            .Produces(StatusCodes.Status401Unauthorized)
            .Produces(StatusCodes.Status403Forbidden)
            .ProducesProblem(StatusCodes.Status409Conflict)
            .Produces(StatusCodes.Status429TooManyRequests);

    private static Task<IResult> ConfirmVehicleMovementsAsync(
        VehicleMovementReportConfirmationRequest request,
        AdministrativeReportService reports,
        ReportExportConfirmationService confirmations,
        IOptions<GoogleOidcOptions> google,
        HttpContext httpContext,
        CancellationToken cancellationToken) =>
        StartConfirmationAsync(
            reports.PrepareVehicleMovementExport(new(
                request.From,
                request.To,
                request.Plate,
                request.DriverName,
                request.CategoryName,
                request.Status)),
            reports,
            confirmations,
            google.Value,
            httpContext,
            cancellationToken);

    private static Task<IResult> ConfirmInstitutionalFleetAsync(
        InstitutionalFleetReportConfirmationRequest request,
        AdministrativeReportService reports,
        ReportExportConfirmationService confirmations,
        IOptions<GoogleOidcOptions> google,
        HttpContext httpContext,
        CancellationToken cancellationToken) =>
        StartConfirmationAsync(
            reports.PrepareInstitutionalFleetExport(new(
                request.From,
                request.To,
                request.Plate,
                request.VehicleIdentification,
                request.DriverName,
                request.Status)),
            reports,
            confirmations,
            google.Value,
            httpContext,
            cancellationToken);

    private static async Task<IResult> StartConfirmationAsync(
        (ReportExportRequest? Request, IReadOnlyDictionary<string, string[]> Errors) prepared,
        AdministrativeReportService reports,
        ReportExportConfirmationService confirmations,
        GoogleOidcOptions google,
        HttpContext httpContext,
        CancellationToken cancellationToken)
    {
        httpContext.Response.Headers.CacheControl = "no-store";
        if (!AuthenticatedUser.TryGetReportExportSession(httpContext.User, out var session))
        {
            return Results.Unauthorized();
        }

        if (prepared.Request is null)
        {
            return Results.ValidationProblem(prepared.Errors);
        }

        if (google.Enabled &&
            await reports.CheckExportSizeAsync(prepared.Request, cancellationToken) is { Count: > 0 } sizeErrors)
        {
            return Results.ValidationProblem(sizeErrors);
        }

        var confirmation = google.Enabled
            ? await confirmations.BeginAsync(session, prepared.Request, cancellationToken)
            : null;
        if (confirmation is null)
        {
            return Results.Problem(
                statusCode: StatusCodes.Status409Conflict,
                title: "Esta conta não confirma exportações pelo Google.",
                extensions: new Dictionary<string, object?>
                {
                    ["code"] = "report_export_google_confirmation_unavailable"
                });
        }

        return Results.Ok(new ReportExportConfirmationStartResponse(
            await ReportExportGooglePass.CreateAuthorizationUrlAsync(httpContext, confirmation.Id),
            confirmation.ExpiresAtUtc));
    }

    private static async Task<IResult> GetConfirmationAsync(
        ReportExportConfirmationService confirmations,
        HttpContext httpContext,
        CancellationToken cancellationToken)
    {
        httpContext.Response.Headers.CacheControl = "no-store";
        if (!AuthenticatedUser.TryGetReportExportSession(httpContext.User, out var session))
        {
            return Results.Unauthorized();
        }

        var (account, confirmation) = await confirmations.GetAsync(session, cancellationToken);
        if (account is null)
        {
            return Results.Forbid();
        }

        var criteria = confirmation?.Request.Criteria;
        return Results.Ok(new ReportExportConfirmationResponse(
            account.UsesGoogle ? "google" : "password",
            ReportExportGooglePass.ToWireValue(confirmation?.State ?? ReportExportConfirmationState.None),
            confirmation?.ExpiresAtUtc,
            criteria is null
                ? null
                : new ReportExportConfirmationRequestResponse(
                    confirmation!.Request.ReportType == "VehicleMovements"
                        ? "vehicle-movements"
                        : "institutional-fleet",
                    criteria.From,
                    criteria.To,
                    criteria.Plate,
                    criteria.DriverName,
                    criteria.CategoryName,
                    criteria.VehicleIdentification,
                    criteria.Status)));
    }

    private static string ToErrorCode(ReportExportConfirmationState? state) => state switch
    {
        null => "report_export_reauthentication_failed",
        ReportExportConfirmationState.Expired => "report_export_confirmation_expired",
        ReportExportConfirmationState.WrongAccount => "report_export_confirmation_wrong_account",
        ReportExportConfirmationState.Cancelled => "report_export_confirmation_cancelled",
        _ => "report_export_confirmation_required"
    };

    private static IResult ToExportResult(
        AdministrativeReportExportResult result,
        HttpContext httpContext)
    {
        if (result.Status == AdministrativeReportExportStatus.Success &&
            result.Report is not null)
        {
            httpContext.Response.Headers.CacheControl = "no-store";
            httpContext.Response.Headers.Pragma = "no-cache";
            return Results.File(
                result.Report.Content,
                "application/pdf",
                result.Report.FileName,
                enableRangeProcessing: false);
        }

        if (result.RetryAfter is { } retryAfter)
        {
            return PasswordConfirmationThrottling.ToResult(httpContext, retryAfter);
        }

        return result.Status switch
        {
            AdministrativeReportExportStatus.Invalid or
                AdministrativeReportExportStatus.TooLarge =>
                Results.ValidationProblem(result.Errors),
            AdministrativeReportExportStatus.Unauthorized => Results.Problem(
                statusCode: StatusCodes.Status403Forbidden,
                title: "Não foi possível confirmar a autorização da exportação.",
                extensions: new Dictionary<string, object?>
                {
                    ["code"] = ToErrorCode(result.GoogleState)
                }),
            _ => Results.Problem(
                statusCode: StatusCodes.Status503ServiceUnavailable,
                title: "Não foi possível gerar o relatório agora.")
        };
    }
}

public sealed record VehicleMovementReportRequest(
    DateOnly From,
    DateOnly To,
    string? Plate = null,
    string? DriverName = null,
    string? CategoryName = null,
    string? Status = null,
    int Page = 1,
    int PageSize = 25);

public sealed record InstitutionalFleetReportRequest(
    DateOnly From,
    DateOnly To,
    string? Plate = null,
    string? VehicleIdentification = null,
    string? DriverName = null,
    string? Status = null,
    int Page = 1,
    int PageSize = 25);

public sealed record VehicleMovementReportExportRequest(
    DateOnly From,
    DateOnly To,
    string? CurrentPassword = null,
    string? Plate = null,
    string? DriverName = null,
    string? CategoryName = null,
    string? Status = null);

public sealed record InstitutionalFleetReportExportRequest(
    DateOnly From,
    DateOnly To,
    string? CurrentPassword = null,
    string? Plate = null,
    string? VehicleIdentification = null,
    string? DriverName = null,
    string? Status = null);

public sealed record VehicleMovementReportConfirmationRequest(
    DateOnly From,
    DateOnly To,
    string? Plate = null,
    string? DriverName = null,
    string? CategoryName = null,
    string? Status = null);

public sealed record InstitutionalFleetReportConfirmationRequest(
    DateOnly From,
    DateOnly To,
    string? Plate = null,
    string? VehicleIdentification = null,
    string? DriverName = null,
    string? Status = null);

public sealed record ReportExportConfirmationStartResponse(
    string AuthorizationUrl,
    DateTime ExpiresAtUtc);

public sealed record ReportExportConfirmationResponse(
    string Method,
    string Status,
    DateTime? ExpiresAtUtc,
    ReportExportConfirmationRequestResponse? Request);

public sealed record ReportExportConfirmationRequestResponse(
    string Report,
    DateOnly From,
    DateOnly To,
    string? Plate,
    string? DriverName,
    string? CategoryName,
    string? VehicleIdentification,
    string? Status);
