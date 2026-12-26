using System.Text.Json;
using ControleAcessoVeiculos.Domain.Entities;
using ControleAcessoVeiculos.Domain.Enums;

namespace ControleAcessoVeiculos.Infrastructure.Authentication;

internal static class PasswordConfirmationAudit
{
    public static Auditoria PauseStarted(int userId, DateTime occurredAtUtc, DateTime pausedUntilUtc) =>
        new(
            occurredAtUtc,
            TipoAcaoAuditoria.Alteracao,
            nameof(Usuario),
            userId,
            userId,
            dadosAnteriores: null,
            dadosNovos: JsonSerializer.Serialize(new
            {
                outcome = "PasswordConfirmationPaused",
                pausedUntilUtc
            }),
            detalhes: "Password confirmation temporarily paused.");
}
