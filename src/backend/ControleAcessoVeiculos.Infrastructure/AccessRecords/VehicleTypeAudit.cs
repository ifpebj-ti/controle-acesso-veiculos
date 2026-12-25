using System.Text.Json;
using ControleAcessoVeiculos.Domain.Entities;
using ControleAcessoVeiculos.Domain.Enums;

namespace ControleAcessoVeiculos.Infrastructure.AccessRecords;

internal static class VehicleTypeAudit
{
    public static Auditoria Create(
        Veiculo vehicle, string source, int actorUserId, DateTime occurredAtUtc) =>
        new(
            occurredAtUtc,
            TipoAcaoAuditoria.Alteracao,
            nameof(Veiculo),
            vehicle.Id,
            actorUserId,
            dadosNovos: JsonSerializer.Serialize(new
            {
                source,
                changedFields = new[] { "vehicleType" }
            }),
            detalhes: "Empty vehicle type filled.");
}
