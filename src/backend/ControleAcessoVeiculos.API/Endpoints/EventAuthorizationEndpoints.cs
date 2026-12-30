using ControleAcessoVeiculos.API.Security;
using ControleAcessoVeiculos.Application;
using ControleAcessoVeiculos.Application.EventAuthorizations;

namespace ControleAcessoVeiculos.API.Endpoints;

public static class EventAuthorizationEndpoints
{
    public static IEndpointRouteBuilder MapEventAuthorizationEndpoints(
        this IEndpointRouteBuilder endpoints)
    {
        var group = endpoints.MapGroup("/event-authorizations")
            .RequireAuthorization(AuthorizationPolicies.ReadEventAuthorizations)
            .WithTags("Event authorizations");

        group.MapGet(string.Empty, SearchAsync)
            .WithName("SearchEventAuthorizations")
            .WithSummary("Consulta autorizações de eventos")
            .WithDescription("Sem filtro, retorna ativos. Use active=true ou active=false; para ambos os estados, use status=all sem active. Filtros, totais e paginação continuam no servidor.")
            .Produces<PagedEventAuthorizations>(StatusCodes.Status200OK)
            .ProducesValidationProblem(StatusCodes.Status400BadRequest)
            .Produces(StatusCodes.Status401Unauthorized)
            .Produces(StatusCodes.Status403Forbidden);
        group.MapPost(string.Empty, CreateAsync)
            .RequireAuthorization(AuthorizationPolicies.ManageEventAuthorizations)
            .WithName("CreateEventAuthorization")
            .WithSummary("Cria uma autorização de evento")
            .WithDescription(VehiclePlateOpenApi.OptionalCompletePlate +
                " requestKey é opcional: o mesmo pedido com a mesma chave devolve 200 com o evento já criado, no estado atual, sem gravar de novo. A mesma chave com outro conteúdo recebe 409.")
            .Produces<EventAuthorizationRecord>(StatusCodes.Status201Created)
            .Produces<EventAuthorizationRecord>(StatusCodes.Status200OK)
            .ProducesValidationProblem(StatusCodes.Status400BadRequest)
            .Produces(StatusCodes.Status401Unauthorized)
            .Produces(StatusCodes.Status403Forbidden)
            .ProducesProblem(StatusCodes.Status409Conflict);
        group.MapPut("/{id:int}", UpdateAsync)
            .RequireAuthorization(AuthorizationPolicies.ManageEventAuthorizations)
            .WithName("UpdateEventAuthorization")
            .WithSummary("Atualiza uma autorização de evento")
            .WithDescription(VehiclePlateOpenApi.OptionalCompletePlate +
                " Regra com entrada registrada mantém placa e tipo, não pode ser removida e só pode reduzir até os veículos presentes. O conflito informa a causa em code e errors por regra. Envie expectedVersionUtc com updatedAtUtc, ou createdAtUtc se nunca alterado, para recusar uma edição desatualizada. requestKey só vale na criação.")
            .Produces<EventAuthorizationRecord>(StatusCodes.Status200OK)
            .ProducesValidationProblem(StatusCodes.Status400BadRequest)
            .Produces(StatusCodes.Status401Unauthorized)
            .Produces(StatusCodes.Status403Forbidden)
            .ProducesProblem(StatusCodes.Status404NotFound)
            .ProducesProblem(StatusCodes.Status409Conflict);
        group.MapDelete("/{id:int}", CancelAsync)
            .RequireAuthorization(AuthorizationPolicies.ManageEventAuthorizations)
            .WithName("CancelEventAuthorization")
            .WithSummary("Cancela uma autorização de evento")
            .Produces(StatusCodes.Status204NoContent)
            .ProducesValidationProblem(StatusCodes.Status400BadRequest)
            .Produces(StatusCodes.Status401Unauthorized)
            .Produces(StatusCodes.Status403Forbidden)
            .ProducesProblem(StatusCodes.Status404NotFound)
            .ProducesProblem(StatusCodes.Status409Conflict);

        return endpoints;
    }

    private static async Task<IResult> SearchAsync(
        [AsParameters] SearchEventAuthorizationsRequest request,
        HttpContext httpContext,
        EventAuthorizationService service,
        CancellationToken cancellationToken)
    {
        var allStatuses = httpContext.Request.Query.ContainsKey("status");
        if (allStatuses && (!string.Equals(request.Status, "all", StringComparison.OrdinalIgnoreCase)
            || httpContext.Request.Query.ContainsKey("active")))
        {
            return Results.ValidationProblem(new Dictionary<string, string[]>
            {
                ["status"] = ["Use status=all sem o parâmetro active para consultar todos os estados."]
            });
        }

        var result = await service.SearchAsync(
            new SearchEventAuthorizationsCommand(
                request.FromUtc,
                request.ToUtc,
                request.Name,
                allStatuses ? null : request.Active,
                request.Page,
                request.PageSize),
            cancellationToken);

        return result.Status == EventAuthorizationOperationStatus.Success
            ? Results.Ok(result.Result)
            : Results.ValidationProblem(result.Errors);
    }

    private static async Task<IResult> CreateAsync(
        EventAuthorizationRequest request,
        HttpContext httpContext,
        EventAuthorizationService service,
        CancellationToken cancellationToken)
    {
        if (!AuthenticatedUser.TryGetId(httpContext.User, out var actorUserId))
        {
            return Results.Unauthorized();
        }

        var result = await service.CreateAsync(
            ToCreateCommand(request),
            actorUserId,
            cancellationToken);

        return ToMutationResult(result, created: true);
    }

    private static async Task<IResult> UpdateAsync(
        int id,
        EventAuthorizationRequest request,
        HttpContext httpContext,
        EventAuthorizationService service,
        CancellationToken cancellationToken)
    {
        if (!AuthenticatedUser.TryGetId(httpContext.User, out var actorUserId))
        {
            return Results.Unauthorized();
        }

        var result = await service.UpdateAsync(
            id,
            new UpdateEventAuthorizationCommand(
                request.Name,
                request.Responsible,
                request.ResponsibleContact,
                request.StartsAtUtc,
                request.EndsAtUtc,
                request.Area,
                request.OvernightAllowed,
                request.ParkingLocation,
                request.VehicleRules?.Select(ToInput).ToArray(),
                request.Notes,
                request.ResponsibleEmail,
                request.ResponsiblePhone,
                request.ExpectedVersionUtc),
            actorUserId,
            cancellationToken);

        return ToMutationResult(result, created: false);
    }

    private static async Task<IResult> CancelAsync(
        int id,
        HttpContext httpContext,
        EventAuthorizationService service,
        CancellationToken cancellationToken)
    {
        if (!AuthenticatedUser.TryGetId(httpContext.User, out var actorUserId))
        {
            return Results.Unauthorized();
        }

        var result = await service.CancelAsync(
            id,
            actorUserId,
            cancellationToken);

        return result.Status switch
        {
            EventAuthorizationOperationStatus.Success => Results.NoContent(),
            EventAuthorizationOperationStatus.Invalid => Results.ValidationProblem(result.Errors),
            EventAuthorizationOperationStatus.NotFound => Results.NotFound(new
            {
                Message = "Autorização de evento não encontrada."
            }),
            _ => Results.Conflict(new
            {
                Code = ConflictCodes.EventAuthorizationCancelled,
                Message = "A autorização de evento já está cancelada."
            })
        };
    }

    private static IResult ToMutationResult(
        EventAuthorizationOperationResult result,
        bool created) =>
        result.Status switch
        {
            EventAuthorizationOperationStatus.Success when created => Results.Created(
                $"/event-authorizations/{result.Event!.Id}",
                result.Event),
            EventAuthorizationOperationStatus.Success or EventAuthorizationOperationStatus.AlreadyCreated =>
                Results.Ok(result.Event),
            EventAuthorizationOperationStatus.Invalid => Results.ValidationProblem(result.Errors),
            EventAuthorizationOperationStatus.NotFound => Results.NotFound(new
            {
                Message = "Autorização de evento não encontrada."
            }),
            _ => Results.Conflict(new
            {
                result.Code,
                Message = result.Errors.Count > 0
                    ? string.Join(' ', result.Errors.Values.SelectMany(messages => messages).Distinct())
                    : "Não foi possível salvar a autorização de evento.",
                result.Errors
            })
        };

    private static CreateEventAuthorizationCommand ToCreateCommand(
        EventAuthorizationRequest request) =>
        new(
            request.Name,
            request.Responsible,
            request.ResponsibleContact,
            request.StartsAtUtc,
            request.EndsAtUtc,
            request.Area,
            request.OvernightAllowed,
            request.ParkingLocation,
            request.VehicleRules?.Select(ToInput).ToArray(),
            request.Notes,
            request.ResponsibleEmail,
            request.ResponsiblePhone,
            request.RequestKey);

    private static EventVehicleRuleInput? ToInput(EventVehicleRuleRequest? request) =>
        request is null ? null : new(request.VehicleType, request.Quantity, request.Plate);
}

public sealed record SearchEventAuthorizationsRequest(
    DateTimeOffset? FromUtc = null,
    DateTimeOffset? ToUtc = null,
    string? Name = null,
    bool? Active = true,
    int Page = 1,
    int PageSize = 25,
    string? Status = null);

public sealed record EventAuthorizationRequest(
    string? Name,
    string? Responsible,
    string? ResponsibleContact,
    DateTimeOffset StartsAtUtc,
    DateTimeOffset EndsAtUtc,
    string? Area,
    bool OvernightAllowed,
    string? ParkingLocation,
    IReadOnlyList<EventVehicleRuleRequest?>? VehicleRules,
    string? Notes = null,
    string? ResponsibleEmail = null,
    string? ResponsiblePhone = null,
    DateTimeOffset? ExpectedVersionUtc = null,
    Guid? RequestKey = null);

public sealed record EventVehicleRuleRequest(
    string? VehicleType,
    int Quantity,
    string? Plate = null);
