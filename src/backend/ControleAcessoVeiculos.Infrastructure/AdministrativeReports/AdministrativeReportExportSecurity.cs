using ControleAcessoVeiculos.Application.AdministrativeReports;
using ControleAcessoVeiculos.Application.Authentication;
using ControleAcessoVeiculos.Application.Authorization;
using ControleAcessoVeiculos.Infrastructure.Authentication;
using ControleAcessoVeiculos.Infrastructure.Data;
using Microsoft.EntityFrameworkCore;

namespace ControleAcessoVeiculos.Infrastructure.AdministrativeReports;

public sealed class AdministrativeReportExportSecurity(
    ControleAcessoVeiculosDbContext dbContext,
    IPasswordHashService passwordHashService,
    TimeProvider timeProvider) : IAdministrativeReportExportSecurity
{
    public async Task<AdministrativeReportExportConfirmation> ConfirmLocalPasswordAsync(
        int actorUserId,
        int credentialVersion,
        string password,
        CancellationToken cancellationToken)
    {
        await using var transaction = await dbContext.Database
            .BeginTransactionAsync(cancellationToken);
        // Same row lock as the password change, because both use the same failure counter.
        var user = await dbContext.Usuarios
            .FromSqlInterpolated($"SELECT * FROM dbo.usuarios WHERE id = {actorUserId} FOR UPDATE")
            .SingleOrDefaultAsync(cancellationToken);
        var now = timeProvider.GetUtcNow().UtcDateTime;
        var actor = user is null
            ? null
            : await (
                from person in dbContext.Pessoas.AsNoTracking()
                from profile in dbContext.Perfis.AsNoTracking()
                where person.Id == user.PessoaId && profile.Id == user.PerfilId
                select new { person.Nome, ProfileName = profile.Nome })
                .SingleOrDefaultAsync(cancellationToken);

        if (user is null ||
            actor is null ||
            user.VersaoCredencial != credentialVersion ||
            !user.PodeAutenticarComSenha(now) ||
            (actor.ProfileName != ProfileNames.Administrator &&
             actor.ProfileName != ProfileNames.TransportationDepartment))
        {
            passwordHashService.PerformDummyVerification(password);
            return AdministrativeReportExportConfirmation.Unauthorized();
        }

        var confirmation = PasswordConfirmationPolicy.Confirm(user, password, passwordHashService, now);
        if (confirmation.FailureRecorded)
        {
            if (confirmation.PausedUntilUtc is { } pausedUntil)
            {
                dbContext.Auditorias.Add(
                    PasswordConfirmationAudit.PauseStarted(actorUserId, now, pausedUntil));
            }

            await dbContext.SaveChangesAsync(cancellationToken);
        }

        await transaction.CommitAsync(cancellationToken);
        if (confirmation.Confirmed)
        {
            return AdministrativeReportExportConfirmation.Success(actor.Nome);
        }

        return confirmation.RetryAfter is { } retryAfter
            ? AdministrativeReportExportConfirmation.Throttled(retryAfter)
            : AdministrativeReportExportConfirmation.Unauthorized();
    }
}
