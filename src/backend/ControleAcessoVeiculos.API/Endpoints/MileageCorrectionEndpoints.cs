using ControleAcessoVeiculos.API.Security;
using ControleAcessoVeiculos.Application.Authorization;
using ControleAcessoVeiculos.Application.InstitutionalVehicleUsages;
using ControleAcessoVeiculos.Domain.Enums;

namespace ControleAcessoVeiculos.API.Endpoints;

public static class MileageCorrectionEndpoints
{
    public static IEndpointRouteBuilder MapMileageCorrectionEndpoints(this IEndpointRouteBuilder endpoints)
    {
        endpoints.MapPost("/institutional-vehicle-usages/{usageId:int}/mileage-correction-requests", SubmitAsync)
            .RequireAuthorization(AuthorizationPolicies.OperateAccess)
            .WithTags("Mileage correction review")
            .WithName("SubmitMileageCorrectionRequest")
            .WithSummary("Solicita correção de quilometragem sem alterar a viagem")
            .Produces<MileageCorrectionRecord>(StatusCodes.Status201Created)
            .Produces<MileageCorrectionRecord>(StatusCodes.Status200OK)
            .Produces(StatusCodes.Status401Unauthorized).Produces(StatusCodes.Status403Forbidden)
            .ProducesValidationProblem().Produces(StatusCodes.Status404NotFound).Produces(StatusCodes.Status409Conflict);

        var group = endpoints.MapGroup("/mileage-correction-requests")
            .RequireAuthorization(AuthorizationPolicies.ReadOperations)
            .WithTags("Mileage correction review");
        group.MapGet(string.Empty, SearchAsync)
            .WithName("SearchMileageCorrectionRequests")
            .WithSummary("Consulta pedidos próprios ou a fila autorizada de revisão")
            .Produces<MileageCorrectionPage>().ProducesValidationProblem()
            .Produces(StatusCodes.Status401Unauthorized).Produces(StatusCodes.Status403Forbidden);
        group.MapGet("/{id:int}", GetAsync)
            .WithName("GetMileageCorrectionRequest")
            .WithSummary("Consulta uma solicitação dentro do escopo do usuário")
            .Produces<MileageCorrectionRecord>().Produces(StatusCodes.Status404NotFound)
            .Produces(StatusCodes.Status401Unauthorized).Produces(StatusCodes.Status403Forbidden);
        group.MapGet("/by-key/{requestKey:guid}", GetByKeyAsync)
            .WithName("GetOwnMileageCorrectionRequestByKey")
            .WithSummary("Reconcilia pedido próprio pela chave, sem reenviar uma mutação")
            .Produces<MileageCorrectionRecord>().Produces(StatusCodes.Status404NotFound)
            .Produces(StatusCodes.Status401Unauthorized).Produces(StatusCodes.Status403Forbidden);
        group.MapPost("/{id:int}/decision", DecideAsync)
            .RequireAuthorization(AuthorizationPolicies.ReviewAccessCorrections)
            .WithName("DecideMileageCorrectionRequest")
            .WithSummary("Aprova ou rejeita solicitação de outra pessoa com justificativa")
            .Produces<MileageCorrectionRecord>().ProducesValidationProblem()
            .Produces(StatusCodes.Status401Unauthorized)
            .Produces(StatusCodes.Status403Forbidden).Produces(StatusCodes.Status404NotFound).Produces(StatusCodes.Status409Conflict);
        group.MapPost("/{id:int}/cancellation", CancelAsync)
            .RequireAuthorization(AuthorizationPolicies.OperateAccess)
            .WithName("CancelMileageCorrectionRequest")
            .WithSummary("Cancela um pedido próprio pendente sem apagar o histórico")
            .Produces<MileageCorrectionRecord>().ProducesValidationProblem()
            .Produces(StatusCodes.Status401Unauthorized)
            .Produces(StatusCodes.Status403Forbidden).Produces(StatusCodes.Status404NotFound).Produces(StatusCodes.Status409Conflict);
        return endpoints;
    }

    private static async Task<IResult> SubmitAsync(
        int usageId, SubmitMileageCorrectionCommand request,
        HttpContext context, MileageCorrectionService service, CancellationToken cancellationToken)
    {
        NoStore(context);
        if (!AuthenticatedUser.TryGetId(context.User, out var actorId)) return Results.Unauthorized();
        return ToResult(await service.SubmitAsync(usageId, request, actorId, cancellationToken));
    }

    private static async Task<IResult> SearchAsync(
        HttpContext context, IMileageCorrectionStore store, CancellationToken cancellationToken,
        string? status = null, int page = 1, int pageSize = 25)
    {
        NoStore(context);
        if (!AuthenticatedUser.TryGetId(context.User, out var actorId)) return Results.Unauthorized();
        StatusSolicitacaoCorrecao? parsedStatus = null;
        if (status is not null)
        {
            // Comparing with the name also refuses the numeric values accepted by TryParse.
            if (!Enum.TryParse<StatusSolicitacaoCorrecao>(status, out var parsed) || status != parsed.ToString())
                return Results.ValidationProblem(new Dictionary<string, string[]>
                {
                    ["status"] = ["Informe Pendente, Aprovada, Rejeitada ou Cancelada."]
                });
            parsedStatus = parsed;
        }

        if (page is < 1 or > 1000000 || pageSize is < 1 or > 100)
            return Results.ValidationProblem(new Dictionary<string, string[]>
            {
                ["pagination"] = ["Informe página entre 1 e 1000000 e tamanho entre 1 e 100."]
            });

        return Results.Ok(await store.SearchAsync(actorId, CanReview(context), parsedStatus,
            page, pageSize, cancellationToken));
    }

    private static async Task<IResult> GetAsync(
        int id, HttpContext context, IMileageCorrectionStore store, CancellationToken cancellationToken)
    {
        NoStore(context);
        if (!AuthenticatedUser.TryGetId(context.User, out var actorId)) return Results.Unauthorized();
        var result = await store.GetAsync(id, actorId, CanReview(context), cancellationToken);
        return result is null ? Results.NotFound() : Results.Ok(result);
    }

    private static async Task<IResult> GetByKeyAsync(
        Guid requestKey, HttpContext context, IMileageCorrectionStore store, CancellationToken cancellationToken)
    {
        NoStore(context);
        if (!AuthenticatedUser.TryGetId(context.User, out var actorId)) return Results.Unauthorized();
        var result = await store.GetByKeyAsync(requestKey, actorId, CanReview(context), cancellationToken);
        return result is null ? Results.NotFound() : Results.Ok(result);
    }

    private static async Task<IResult> DecideAsync(
        int id, MileageCorrectionDecisionRequest request, HttpContext context,
        MileageCorrectionService service, CancellationToken cancellationToken)
    {
        NoStore(context);
        if (!AuthenticatedUser.TryGetId(context.User, out var actorId)) return Results.Unauthorized();
        var decision = request.Decision switch
        {
            "Approve" => StatusSolicitacaoCorrecao.Aprovada,
            "Reject" => StatusSolicitacaoCorrecao.Rejeitada,
            _ => StatusSolicitacaoCorrecao.Pendente
        };
        return ToResult(await service.DecideAsync(id, decision, request.Justification, actorId, cancellationToken));
    }

    private static async Task<IResult> CancelAsync(
        int id, MileageCorrectionCancellationRequest request, HttpContext context,
        MileageCorrectionService service, CancellationToken cancellationToken)
    {
        NoStore(context);
        if (!AuthenticatedUser.TryGetId(context.User, out var actorId)) return Results.Unauthorized();
        return ToResult(await service.DecideAsync(id, StatusSolicitacaoCorrecao.Cancelada,
            request.Justification, actorId, cancellationToken));
    }

    private static bool CanReview(HttpContext context) =>
        context.User.IsInRole(ProfileNames.Administrator) ||
        context.User.IsInRole(ProfileNames.TransportationDepartment);

    private static void NoStore(HttpContext context) => context.Response.Headers.CacheControl = "no-store";

    private static IResult ToResult(MileageCorrectionResult result) => result.Status switch
    {
        MileageCorrectionStatus.Created => Results.Created(
            $"/mileage-correction-requests/{result.Request!.Id}", result.Request),
        MileageCorrectionStatus.Success => Results.Ok(result.Request),
        MileageCorrectionStatus.NotFound => Results.NotFound(),
        MileageCorrectionStatus.Forbidden => Results.Forbid(),
        MileageCorrectionStatus.Invalid => Results.ValidationProblem(
            result.Errors!.ToDictionary(x => x.Key, x => x.Value)),
        MileageCorrectionStatus.AlreadyPending => Conflict("MileageCorrectionAlreadyPending",
            "Esta viagem já tem uma correção pendente. Aguarde a decisão."),
        MileageCorrectionStatus.BaseChanged => Conflict("MileageCorrectionBaseChanged",
            "A quilometragem da viagem mudou. Atualize os dados e faça um novo pedido."),
        MileageCorrectionStatus.AlreadyDecided => Conflict("MileageCorrectionAlreadyDecided",
            "Esta solicitação já foi decidida ou cancelada."),
        _ => Conflict("MileageCorrectionRequestKeyReused",
            "Esta chave já identifica outro pedido. Consulte o pedido antes de tentar novamente.")
    };

    private static IResult Conflict(string code, string message) =>
        Results.Conflict(new { Code = code, Message = message });
}

public sealed record MileageCorrectionDecisionRequest(string Decision, string Justification);
public sealed record MileageCorrectionCancellationRequest(string Justification);
