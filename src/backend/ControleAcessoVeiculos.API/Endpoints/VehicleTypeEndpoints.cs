using ControleAcessoVeiculos.API.Security;
using ControleAcessoVeiculos.Application.VehicleTypes;

namespace ControleAcessoVeiculos.API.Endpoints;

public static class VehicleTypeEndpoints
{
    public static IEndpointRouteBuilder MapVehicleTypeEndpoints(this IEndpointRouteBuilder endpoints)
    {
        endpoints.MapPut("/vehicles/{vehicleId:int:min(1)}/type", CorrectAsync)
            .RequireAuthorization(AuthorizationPolicies.CorrectVehicleTypes)
            .WithTags("Vehicles")
            .WithName("CorrectVehicleType")
            .WithSummary("Corrige o tipo gravado de um veículo fora da frota")
            .WithDescription("Somente Transporte, com motivo. currentVehicleType deve ser o tipo exibido na tela; se ele mudou, a resposta é 409. O 409 informa a causa em code.");

        return endpoints;
    }

    private static async Task<IResult> CorrectAsync(
        int vehicleId,
        CorrectVehicleTypeCommand request,
        HttpContext httpContext,
        VehicleTypeCorrectionService service,
        CancellationToken cancellationToken)
    {
        if (!AuthenticatedUser.TryGetId(httpContext.User, out var actorUserId))
        {
            return Results.Unauthorized();
        }

        var result = await service.CorrectAsync(vehicleId, request, actorUserId, cancellationToken);

        return result.Status switch
        {
            VehicleTypeCorrectionStatus.Success => Results.Ok(result.Vehicle),
            VehicleTypeCorrectionStatus.NotFound => Results.NotFound(new
            {
                Message = "Veículo não encontrado."
            }),
            VehicleTypeCorrectionStatus.Conflict => Results.Conflict(new
            {
                result.Code,
                Message = "Não foi possível corrigir o tipo do veículo.",
                Errors = result.Errors
            }),
            _ => Results.ValidationProblem(result.Errors)
        };
    }
}
