using ControleAcessoVeiculos.API.Security;
using ControleAcessoVeiculos.Application;
using ControleAcessoVeiculos.Application.InstitutionalDrivers;

namespace ControleAcessoVeiculos.API.Endpoints;

public static class InstitutionalDriverEndpoints
{
    public static IEndpointRouteBuilder MapInstitutionalDriverEndpoints(
        this IEndpointRouteBuilder endpoints)
    {
        var group = endpoints.MapGroup("/institutional-drivers")
            .RequireAuthorization(AuthorizationPolicies.ReadInstitutionalDrivers)
            .WithTags("Institutional drivers");

        group.MapGet(string.Empty, ListActiveAsync)
            .WithName("ListActiveInstitutionalDrivers")
            .WithSummary("Lista motoristas institucionais autorizados e ativos");
        group.MapPost(string.Empty, AuthorizeAsync)
            .RequireAuthorization(AuthorizationPolicies.ManageInstitutionalDrivers)
            .WithName("AuthorizeInstitutionalDriver")
            .WithSummary("Autoriza um motorista institucional")
            .WithDescription("Nome semelhante ao de outro motorista, ativo ou desativado, devolve 409 em possibleDuplicate até a confirmação por confirmPossibleDuplicate. O 409 informa a causa em code. requestKey é opcional: o mesmo pedido com a mesma chave devolve 200 com a autorização já criada, sem gravar de novo.");
        group.MapDelete("/{id:int}", DeactivateAsync)
            .RequireAuthorization(AuthorizationPolicies.ManageInstitutionalDrivers)
            .WithName("DeactivateInstitutionalDriver")
            .WithSummary("Desativa uma autorização de motorista institucional");

        group.MapGet("/inactive", ListInactiveAsync)
            .RequireAuthorization(AuthorizationPolicies.ReadTransportationRegistry)
            .WithName("ListInactiveInstitutionalDrivers")
            .WithSummary("Lista motoristas institucionais desativados");
        group.MapPost("/{id:int}/reactivation", ReactivateAsync)
            .RequireAuthorization(AuthorizationPolicies.ManageInstitutionalDrivers)
            .WithName("ReactivateInstitutionalDriver")
            .WithSummary("Reativa a autorização existente de um motorista institucional")
            .WithDescription("Corpo opcional. Nome semelhante ao de um motorista ativo devolve 409 em possibleDuplicate até a confirmação por confirmPossibleDuplicate. O 409 informa a causa em code.");

        return endpoints;
    }

    private static async Task<IResult> ListActiveAsync(
        InstitutionalDriverService service,
        CancellationToken cancellationToken) =>
        Results.Ok(await service.ListActiveAsync(cancellationToken));

    private static async Task<IResult> ListInactiveAsync(
        InstitutionalDriverService service,
        CancellationToken cancellationToken) =>
        Results.Ok(await service.ListInactiveAsync(cancellationToken));

    private static async Task<IResult> AuthorizeAsync(
        AuthorizeInstitutionalDriverRequest request,
        HttpContext httpContext,
        InstitutionalDriverService service,
        CancellationToken cancellationToken)
    {
        if (!AuthenticatedUser.TryGetId(httpContext.User, out var actorUserId))
        {
            return Results.Unauthorized();
        }

        var result = await service.AuthorizeAsync(
            new AuthorizeInstitutionalDriverCommand(
                request.Name,
                request.DocumentType,
                request.DocumentNumber,
                request.ConfirmPossibleDuplicate,
                request.RequestKey),
            actorUserId,
            cancellationToken);

        return result.Status switch
        {
            AuthorizeInstitutionalDriverStatus.Success => Results.Created(
                $"/institutional-drivers/{result.Driver!.Id}",
                result.Driver),
            AuthorizeInstitutionalDriverStatus.AlreadyAuthorized => Results.Ok(result.Driver),
            AuthorizeInstitutionalDriverStatus.Conflict => Results.Conflict(new
            {
                result.Code,
                Message = "Não foi possível autorizar o motorista institucional.",
                Errors = result.Errors
            }),
            _ => Results.ValidationProblem(result.Errors)
        };
    }

    private static async Task<IResult> ReactivateAsync(
        int id,
        ReactivateInstitutionalDriverRequest? request,
        HttpContext httpContext,
        InstitutionalDriverService service,
        CancellationToken cancellationToken)
    {
        if (!AuthenticatedUser.TryGetId(httpContext.User, out var actorUserId))
        {
            return Results.Unauthorized();
        }

        if (id <= 0)
        {
            return Results.ValidationProblem(new Dictionary<string, string[]>
            {
                ["id"] = ["O identificador deve ser maior que zero."]
            });
        }

        var result = await service.ReactivateAsync(
            id,
            request?.ConfirmPossibleDuplicate ?? false,
            actorUserId,
            cancellationToken);

        return result.Status switch
        {
            ReactivateInstitutionalDriverStatus.Success => Results.NoContent(),
            ReactivateInstitutionalDriverStatus.NotFound => Results.NotFound(new
            {
                Message = "Autorização de motorista institucional não encontrada."
            }),
            _ => Results.Conflict(new
            {
                result.Code,
                Message = "Não foi possível reativar o motorista institucional.",
                Errors = result.Errors
            })
        };
    }

    private static async Task<IResult> DeactivateAsync(
        int id,
        HttpContext httpContext,
        InstitutionalDriverService service,
        CancellationToken cancellationToken)
    {
        if (!AuthenticatedUser.TryGetId(httpContext.User, out var actorUserId))
        {
            return Results.Unauthorized();
        }

        if (id <= 0)
        {
            return Results.ValidationProblem(new Dictionary<string, string[]>
            {
                ["id"] = ["O identificador deve ser maior que zero."]
            });
        }

        var result = await service.DeactivateAsync(
            id,
            actorUserId,
            cancellationToken);

        return result.Status switch
        {
            DeactivateInstitutionalDriverStatus.Success => Results.NoContent(),
            DeactivateInstitutionalDriverStatus.NotFound => Results.NotFound(new
            {
                Message = "Autorização de motorista institucional não encontrada."
            }),
            _ => Results.Conflict(new
            {
                Code = ConflictCodes.DriverAlreadyInactive,
                Message = "A autorização de motorista institucional já está inativa."
            })
        };
    }
}

public sealed record AuthorizeInstitutionalDriverRequest(
    string? Name,
    string? DocumentType = null,
    string? DocumentNumber = null,
    bool ConfirmPossibleDuplicate = false,
    Guid? RequestKey = null);

public sealed record ReactivateInstitutionalDriverRequest(bool ConfirmPossibleDuplicate = false);
