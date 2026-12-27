using System.Globalization;
using System.Text.Json.Serialization;
using ControleAcessoVeiculos.API.Security;
using ControleAcessoVeiculos.Application;
using ControleAcessoVeiculos.Application.AccessRecords;
using Microsoft.Extensions.Options;

namespace ControleAcessoVeiculos.API.Endpoints;

public static class VehicleAccessEndpoints
{
    internal const string ServerTimeHeader = "X-Server-Time";

    public static IEndpointRouteBuilder MapVehicleAccessEndpoints(
        this IEndpointRouteBuilder endpoints)
    {
        var group = endpoints.MapGroup("/access-records")
            .WithTags("Vehicle access");

        group.MapPost("/entries", RegisterEntryAsync)
            .RequireAuthorization(AuthorizationPolicies.RegisterGeneralAccessEntry)
            .Produces(StatusCodes.Status403Forbidden)
            .WithName("RegisterVehicleEntry")
            .WithSummary("Registra a entrada de um veículo")
            .WithDescription(VehiclePlateOpenApi.CompletePlate +
                " Categorias aceitas: " + string.Join(", ", AccessCategoryNames.Supported) +
                ". Federal identifica servidor federal; categoria não concede autorização." +
                " exitDeadlineMinutes é opcional, de 1 a 120, contado da entrada oficial; null é sem prazo." +
                " Sem o campo, Mototáxi recebe 10 minutos e as outras categorias ficam sem prazo." +
                " O 409 informa a causa em code.");
        group.MapGet("/open", ListOpenAsync)
            .RequireAuthorization(AuthorizationPolicies.ReadOperations)
            .WithName("ListOpenVehicleAccesses")
            .WithSummary("Lista acessos de veículos ainda abertos")
            .WithDescription("exitDeadlineAtUtc é o prazo de saída, ou null. O cabeçalho " + ServerTimeHeader +
                " traz a hora do servidor em UTC, para comparar com o prazo sem usar o relógio do aparelho.");
        group.MapPost("/{accessRecordId:int}/exit", RegisterExitAsync)
            .RequireAuthorization(AuthorizationPolicies.OperateAccess)
            .WithName("RegisterVehicleExit")
            .WithSummary("Registra a saída de um veículo")
            .WithDescription("Acesso já encerrado devolve 409 com code AccessClosed.");
        group.MapPost("/{accessRecordId:int}/exit-deadline/extension", ExtendExitDeadlineAsync)
            .RequireAuthorization(AuthorizationPolicies.RegisterGeneralAccessEntry)
            .WithName("ExtendVehicleExitDeadline")
            .WithSummary("Dá mais tempo a um acesso aberto que tem prazo de saída")
            .WithDescription("Soma de 1 a 120 minutos ao prazo atual, ou à hora do servidor se ele já passou. " +
                "Devolve 409 com code ExitDeadlineChanged, AccessClosed ou AccessWithoutExitDeadline.")
            .Produces<VehicleAccessRecord>()
            .ProducesValidationProblem()
            .Produces(StatusCodes.Status403Forbidden)
            .Produces(StatusCodes.Status404NotFound)
            .Produces(StatusCodes.Status409Conflict);
        group.MapPost("/{accessRecordId:int}/exceptional-closure", CloseExceptionallyAsync)
            .RequireAuthorization(AuthorizationPolicies.ExceptionallyCloseAccessRecords)
            .WithName("ExceptionallyCloseVehicleAccess")
            .WithSummary("Encerra um acesso excepcionalmente sem inventar horário de saída")
            .WithDescription("Acesso já encerrado devolve 409 com code AccessClosed.");
        group.MapGet("/history", SearchHistoryAsync)
            .RequireAuthorization(AuthorizationPolicies.ReviewAccessRecords)
            .WithName("SearchVehicleAccessHistory")
            .WithSummary("Consulta o histórico de acessos de veículos")
            .WithDescription(VehiclePlateOpenApi.PartialPlateFilter);
        group.MapPut("/{accessRecordId:int}/correction", CorrectAsync)
            .RequireAuthorization(AuthorizationPolicies.CorrectAccessRecords)
            .WithName("CorrectVehicleAccess")
            .WithSummary("Correção direta legada; substituída pela solicitação de revisão")
            .WithDescription("Com revisão obrigatória, retorna 409/CorrectionApprovalRequired sem alterar o registro.")
            .Produces(StatusCodes.Status409Conflict);

        return endpoints;
    }

    private static async Task<IResult> RegisterEntryAsync(
        RegisterVehicleEntryRequest request,
        HttpContext httpContext,
        VehicleAccessService vehicleAccessService,
        CancellationToken cancellationToken)
    {
        if (!AuthenticatedUser.TryGetId(httpContext.User, out var actorUserId))
        {
            return Results.Unauthorized();
        }

        var result = await vehicleAccessService.RegisterEntryAsync(
            new RegisterVehicleEntryCommand(
                request.DriverName,
                request.Plate,
                request.Objective,
                request.CategoryName,
                request.DocumentType,
                request.DocumentNumber,
                request.VehicleType,
                request.Brand,
                request.Model,
                request.Color,
                request.Year,
                request.Observation,
                request.EventAuthorizationId,
                request.VehicleId,
                request.PersonId),
            actorUserId,
            request.ExitDeadline,
            cancellationToken);

        return result.Status switch
        {
            RegisterVehicleEntryStatus.Success => Results.Created(
                $"/access-records/{result.AccessRecord!.Id}",
                result.AccessRecord),
            RegisterVehicleEntryStatus.Conflict => Results.Conflict(new
            {
                result.Code,
                Message = "Não foi possível registrar a entrada.",
                Errors = result.Errors
            }),
            _ => Results.ValidationProblem(result.Errors)
        };
    }

    private static async Task<IResult> ListOpenAsync(
        HttpResponse response,
        VehicleAccessService vehicleAccessService,
        CancellationToken cancellationToken)
    {
        var open = await vehicleAccessService.ListOpenAsync(cancellationToken);
        // The body stays a list, so the clients that already read it keep working.
        response.Headers[ServerTimeHeader] = open.ServerTimeUtc.ToString("O", CultureInfo.InvariantCulture);
        return Results.Ok(open.Items);
    }

    private static async Task<IResult> ExtendExitDeadlineAsync(
        int accessRecordId,
        ExtendExitDeadlineRequest request,
        HttpContext httpContext,
        VehicleAccessService vehicleAccessService,
        CancellationToken cancellationToken)
    {
        if (!AuthenticatedUser.TryGetId(httpContext.User, out var actorUserId))
        {
            return Results.Unauthorized();
        }

        var result = await vehicleAccessService.ExtendExitDeadlineAsync(
            accessRecordId,
            new ExtendExitDeadlineCommand(request.Minutes, request.ExpectedExitDeadlineAtUtc),
            actorUserId,
            cancellationToken);

        return result.Status switch
        {
            ExtendExitDeadlineStatus.Success => Results.Ok(result.AccessRecord),
            ExtendExitDeadlineStatus.Invalid => Results.ValidationProblem(result.Errors!),
            ExtendExitDeadlineStatus.NotFound => Results.NotFound(new
            {
                Message = "Registro de acesso não encontrado."
            }),
            ExtendExitDeadlineStatus.AccessClosed => Results.Conflict(new
            {
                Code = ConflictCodes.AccessClosed,
                Message = "O registro de acesso já foi encerrado."
            }),
            ExtendExitDeadlineStatus.WithoutDeadline => Results.Conflict(new
            {
                Code = "AccessWithoutExitDeadline",
                Message = "Este acesso não tem prazo de saída."
            }),
            _ => Results.Conflict(new
            {
                Code = "ExitDeadlineChanged",
                Message = "O prazo mudou desde a última consulta. Atualize a lista e confira."
            })
        };
    }

    private static async Task<IResult> RegisterExitAsync(
        int accessRecordId,
        HttpContext httpContext,
        VehicleAccessService vehicleAccessService,
        CancellationToken cancellationToken)
    {
        if (!AuthenticatedUser.TryGetId(httpContext.User, out var actorUserId))
        {
            return Results.Unauthorized();
        }

        var result = await vehicleAccessService.CloseAsync(
            accessRecordId,
            actorUserId,
            cancellationToken);

        return result.Status switch
        {
            CloseVehicleAccessStatus.Success => Results.Ok(result.AccessRecord),
            CloseVehicleAccessStatus.NotFound => Results.NotFound(new
            {
                Message = "Registro de acesso não encontrado."
            }),
            _ => Results.Conflict(new
            {
                Code = ConflictCodes.AccessClosed,
                Message = "O registro de acesso já foi encerrado."
            })
        };
    }

    private static async Task<IResult> SearchHistoryAsync(
        [AsParameters] SearchVehicleAccessesRequest request,
        VehicleAccessService vehicleAccessService,
        CancellationToken cancellationToken)
    {
        var result = await vehicleAccessService.SearchHistoryAsync(
            new SearchVehicleAccessesCommand(
                request.Plate,
                request.DriverName,
                request.CategoryName,
                request.Status,
                request.From,
                request.To,
                request.Page,
                request.PageSize),
            cancellationToken);

        return result.Status == SearchVehicleAccessesStatus.Success
            ? Results.Ok(result.Result)
            : Results.ValidationProblem(result.Errors);
    }

    private static async Task<IResult> CloseExceptionallyAsync(
        int accessRecordId,
        ExceptionallyCloseVehicleAccessRequest request,
        HttpContext httpContext,
        VehicleAccessService vehicleAccessService,
        CancellationToken cancellationToken)
    {
        if (!AuthenticatedUser.TryGetId(httpContext.User, out var actorUserId))
        {
            return Results.Unauthorized();
        }

        var result = await vehicleAccessService.CloseExceptionallyAsync(
            accessRecordId,
            new ExceptionallyCloseVehicleAccessCommand(
                request.Reason,
                request.Observation,
                request.ObservedExitAtUtc),
            actorUserId,
            cancellationToken);

        return result.Status switch
        {
            CloseVehicleAccessStatus.Success => Results.Ok(result.AccessRecord),
            CloseVehicleAccessStatus.Invalid =>
                Results.ValidationProblem(result.Errors!),
            CloseVehicleAccessStatus.NotFound => Results.NotFound(new
            {
                Message = "Registro de acesso não encontrado."
            }),
            _ => Results.Conflict(new
            {
                Code = ConflictCodes.AccessClosed,
                Message = "O registro de acesso já foi encerrado."
            })
        };
    }

    private static async Task<IResult> CorrectAsync(
        int accessRecordId,
        CorrectVehicleAccessRequest request,
        HttpContext httpContext,
        VehicleAccessService vehicleAccessService,
        IOptions<AccessCorrectionReviewOptions> reviewOptions,
        CancellationToken cancellationToken)
    {
        if (!AuthenticatedUser.TryGetId(httpContext.User, out var actorUserId))
        {
            return Results.Unauthorized();
        }

        if (reviewOptions.Value.RequireApproval)
        {
            httpContext.Response.Headers.CacheControl = "no-store";
            return Results.Conflict(new
            {
                Code = "CorrectionApprovalRequired",
                Message = "Solicite a correção para revisão antes de alterar o registro."
            });
        }

        var result = await vehicleAccessService.CorrectAsync(
            accessRecordId,
            new CorrectVehicleAccessCommand(
                request.Objective,
                request.CategoryName,
                request.Observation,
                request.Justification),
            actorUserId,
            cancellationToken);

        return result.Status switch
        {
            CorrectVehicleAccessStatus.Success => Results.Ok(result.AccessRecord),
            CorrectVehicleAccessStatus.NotFound => Results.NotFound(new
            {
                Message = "Registro de acesso não encontrado."
            }),
            CorrectVehicleAccessStatus.Conflict => Results.Conflict(new
            {
                result.Code,
                Message = "Não foi possível corrigir o registro de acesso.",
                Errors = result.Errors
            }),
            _ => Results.ValidationProblem(result.Errors)
        };
    }

}

public sealed record RegisterVehicleEntryRequest(
    string DriverName,
    string Plate,
    string Objective,
    string CategoryName,
    string? DocumentType = null,
    string? DocumentNumber = null,
    string? VehicleType = null,
    string? Brand = null,
    string? Model = null,
    string? Color = null,
    int? Year = null,
    string? Observation = null,
    int? EventAuthorizationId = null,
    int? VehicleId = null,
    int? PersonId = null)
{
    /// <summary>Minutes to leave, from 1 to 120. An explicit null means without a deadline.</summary>
    public int? ExitDeadlineMinutes
    {
        get => ExitDeadline?.Minutes;
        init => ExitDeadline = new(value);
    }

    /// <summary>Null when the client did not send the field, which differs from sending null.</summary>
    [JsonIgnore]
    public ExitDeadlineChoice? ExitDeadline { get; private init; }
}

public sealed record ExtendExitDeadlineRequest(
    int? Minutes = null,
    DateTimeOffset? ExpectedExitDeadlineAtUtc = null);

public sealed record SearchVehicleAccessesRequest(
    string? Plate = null,
    string? DriverName = null,
    string? CategoryName = null,
    string? Status = null,
    DateTimeOffset? From = null,
    DateTimeOffset? To = null,
    int Page = 1,
    int PageSize = 25);

public sealed record CorrectVehicleAccessRequest(
    string Objective,
    string CategoryName,
    string? Observation,
    string Justification);

public sealed record ExceptionallyCloseVehicleAccessRequest(
    string Reason,
    string Observation,
    DateTimeOffset? ObservedExitAtUtc = null);
