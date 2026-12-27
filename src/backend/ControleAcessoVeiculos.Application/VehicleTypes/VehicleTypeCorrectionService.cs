using ControleAcessoVeiculos.Domain.Entities;

namespace ControleAcessoVeiculos.Application.VehicleTypes;

public sealed class VehicleTypeCorrectionService(
    IVehicleTypeCorrectionStore store,
    TimeProvider timeProvider)
{
    public async Task<VehicleTypeCorrectionResult> CorrectAsync(
        int vehicleId,
        CorrectVehicleTypeCommand command,
        int actorUserId,
        CancellationToken cancellationToken = default)
    {
        ArgumentOutOfRangeException.ThrowIfNegativeOrZero(vehicleId);
        ArgumentOutOfRangeException.ThrowIfNegativeOrZero(actorUserId);

        var errors = Validate(command);
        if (errors.Count > 0)
        {
            return new(VehicleTypeCorrectionStatus.Invalid, null, errors);
        }

        var newType = command.VehicleType!.Trim();
        var status = await store.TryCorrectAsync(
            vehicleId,
            NormalizeOptional(command.CurrentVehicleType),
            newType,
            command.Reason!.Trim(),
            actorUserId,
            timeProvider.GetUtcNow().UtcDateTime,
            cancellationToken);

        return status switch
        {
            VehicleTypeCorrectionStoreStatus.Success =>
                new(VehicleTypeCorrectionStatus.Success, new(vehicleId, newType), NoErrors()),
            VehicleTypeCorrectionStoreStatus.NotFound =>
                new(VehicleTypeCorrectionStatus.NotFound, null, NoErrors()),
            VehicleTypeCorrectionStoreStatus.FleetVehicle =>
                Conflict(ConflictCodes.VehicleBelongsToFleet, "vehicle",
                    "O veículo é da frota. Corrija o tipo no cadastro da frota."),
            VehicleTypeCorrectionStoreStatus.OccupiesTypeQuota =>
                Conflict(ConflictCodes.VehicleOccupiesEventQuota, "vehicle",
                    "O veículo está em um acesso aberto que ocupa uma vaga de evento por tipo. Registre a saída antes de corrigir o tipo."),
            _ => Conflict(ConflictCodes.VehicleTypeChanged, "currentVehicleType",
                "O tipo do veículo mudou depois da consulta. Atualize os dados e confira antes de corrigir.")
        };
    }

    private static Dictionary<string, string[]> Validate(CorrectVehicleTypeCommand command)
    {
        var errors = new Dictionary<string, string[]>();
        if (string.IsNullOrWhiteSpace(command.VehicleType) ||
            command.VehicleType.Trim().Length > 50 ||
            command.VehicleType.Any(char.IsControl))
        {
            errors["vehicleType"] = ["Informe o tipo do veículo com até 50 caracteres, sem controles."];
        }
        else if (command.VehicleType.Trim() == NormalizeOptional(command.CurrentVehicleType))
        {
            errors["vehicleType"] = ["Informe um tipo diferente do atual."];
        }

        // Corrections share one rule for reasons, counted as PostgreSQL counts characters.
        if (!SolicitacaoCorrecaoQuilometragem.MotivoValido(command.Reason))
        {
            errors["reason"] = ["O motivo deve possuir entre 10 e 500 caracteres, sem caracteres nulos."];
        }

        return errors;
    }

    private static string? NormalizeOptional(string? value) =>
        string.IsNullOrWhiteSpace(value) ? null : value.Trim();

    private static VehicleTypeCorrectionResult Conflict(string code, string field, string message) =>
        new(
            VehicleTypeCorrectionStatus.Conflict,
            null,
            new Dictionary<string, string[]> { [field] = [message] },
            code);

    private static Dictionary<string, string[]> NoErrors() => [];
}
