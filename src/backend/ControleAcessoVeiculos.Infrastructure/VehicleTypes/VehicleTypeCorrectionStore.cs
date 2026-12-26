using System.Text.Json;
using ControleAcessoVeiculos.Application.VehicleTypes;
using ControleAcessoVeiculos.Domain.Entities;
using ControleAcessoVeiculos.Domain.Enums;
using ControleAcessoVeiculos.Infrastructure.Data;
using Microsoft.EntityFrameworkCore;

namespace ControleAcessoVeiculos.Infrastructure.VehicleTypes;

public sealed class VehicleTypeCorrectionStore(ControleAcessoVeiculosDbContext dbContext)
    : IVehicleTypeCorrectionStore
{
    public async Task<VehicleTypeCorrectionStoreStatus> TryCorrectAsync(
        int vehicleId,
        string? expectedType,
        string newType,
        string reason,
        int actorUserId,
        DateTime correctedAtUtc,
        CancellationToken cancellationToken)
    {
        await using var transaction = await dbContext.Database.BeginTransactionAsync(cancellationToken);

        // Same lock as general entries, so no access can open while the type changes.
        var vehicle = await dbContext.Veiculos
            .FromSqlInterpolated(
                $"SELECT * FROM dbo.veiculos WHERE id = {vehicleId} FOR NO KEY UPDATE")
            .SingleOrDefaultAsync(cancellationToken);

        if (vehicle is null)
        {
            return VehicleTypeCorrectionStoreStatus.NotFound;
        }

        if (vehicle.EhInstitucional)
        {
            return VehicleTypeCorrectionStoreStatus.FleetVehicle;
        }

        var storedType = string.IsNullOrWhiteSpace(vehicle.Tipo) ? null : vehicle.Tipo.Trim();
        if (storedType != expectedType)
        {
            return VehicleTypeCorrectionStoreStatus.StaleType;
        }

        // The slot stays with the rule chosen at the entry. Changing the type now would leave
        // the vehicle in the slot of another type and the slot of its real type free.
        var eventType = newType.ToUpperInvariant();
        if (await (
                from access in dbContext.RegistrosAcesso
                join rule in dbContext.AutorizacoesVeiculosEventos
                    on access.AutorizacaoVeiculoEventoId equals rule.Id
                where access.VeiculoId == vehicleId &&
                    (access.DataHoraSaida ?? access.DataHoraRegularizacao) == null &&
                    rule.Placa == null &&
                    rule.TipoVeiculo != eventType
                select access.Id).AnyAsync(cancellationToken))
        {
            return VehicleTypeCorrectionStoreStatus.OccupiesTypeQuota;
        }

        vehicle.CorrigirTipo(newType, correctedAtUtc);
        dbContext.Auditorias.Add(new Auditoria(
            correctedAtUtc,
            TipoAcaoAuditoria.Alteracao,
            nameof(Veiculo),
            vehicle.Id,
            actorUserId,
            dadosAnteriores: JsonSerializer.Serialize(new { vehicleType = storedType }),
            dadosNovos: JsonSerializer.Serialize(new
            {
                source = "vehicle-type-correction",
                vehicleType = newType,
                reason
            }),
            detalhes: "Vehicle type corrected."));
        await dbContext.SaveChangesAsync(cancellationToken);
        await transaction.CommitAsync(cancellationToken);

        return VehicleTypeCorrectionStoreStatus.Success;
    }
}
