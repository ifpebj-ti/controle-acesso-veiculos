using ControleAcessoVeiculos.Domain.Entities;

namespace ControleAcessoVeiculos.Application.Authentication;

// Every operation that asks a signed-in person for the current password shares this
// counter. Otherwise one of them could be used to keep guessing while another is paused.
public static class PasswordConfirmationPolicy
{
    public const int MaximumFailures = 5;
    public static readonly TimeSpan Window = TimeSpan.FromMinutes(15);
    public static readonly TimeSpan Pause = TimeSpan.FromMinutes(5);

    // The caller holds the account row lock and saves the account in the same transaction.
    public static PasswordConfirmation Confirm(
        Usuario user,
        string password,
        IPasswordHashService passwordHashService,
        DateTime nowUtc)
    {
        if (user.PausaConfirmacaoSenhaAte is { } pausedUntil && pausedUntil > nowUtc)
        {
            return new(false, RetryAfter: pausedUntil - nowUtc);
        }

        if (passwordHashService.Verify(user.SenhaHash!, password) !=
            PasswordHashVerificationResult.Failed)
        {
            return new(true);
        }

        user.RegistrarFalhaConfirmacaoSenha(nowUtc, MaximumFailures, Window, Pause);
        return user.PausaConfirmacaoSenhaAte is { } until && until > nowUtc
            ? new(false, FailureRecorded: true, PausedUntilUtc: until, RetryAfter: until - nowUtc)
            : new(false, FailureRecorded: true);
    }
}

// PausedUntilUtc is set only by the failure that starts the pause.
public sealed record PasswordConfirmation(
    bool Confirmed,
    bool FailureRecorded = false,
    DateTime? PausedUntilUtc = null,
    TimeSpan? RetryAfter = null);
