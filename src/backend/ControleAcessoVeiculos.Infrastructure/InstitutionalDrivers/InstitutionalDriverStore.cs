using System.Text.Json;
using ControleAcessoVeiculos.Application;
using ControleAcessoVeiculos.Application.InstitutionalDrivers;
using ControleAcessoVeiculos.Domain.Entities;
using ControleAcessoVeiculos.Domain.Enums;
using ControleAcessoVeiculos.Domain.Policies;
using ControleAcessoVeiculos.Infrastructure.Data;
using Microsoft.EntityFrameworkCore;
using Npgsql;

namespace ControleAcessoVeiculos.Infrastructure.InstitutionalDrivers;

public sealed class InstitutionalDriverStore(
    ControleAcessoVeiculosDbContext dbContext) : IInstitutionalDriverStore
{
    public async Task<InstitutionalDriverStoreAuthorization> TryAuthorizeAsync(
        InstitutionalDriverData driver,
        int actorUserId,
        DateTime occurredAtUtc,
        CancellationToken cancellationToken)
    {
        await using var transaction = await dbContext.Database.BeginTransactionAsync(
            cancellationToken);

        try
        {
            // Authorizations are rare; one at a time keeps simultaneous homonyms visible.
            await LockAuthorizationsAsync(cancellationToken);
            var signature = driver.RequestKey is null ? null : RequestSignature.Compute(driver);
            if (await FindAuthorizedAsync(driver.RequestKey, signature, actorUserId, cancellationToken) is { } authorized)
            {
                return authorized;
            }

            var person = driver.DocumentNumber is null
                ? null
                : await dbContext.Pessoas.SingleOrDefaultAsync(
                    item => item.DocumentoTipo == driver.DocumentType &&
                        item.DocumentoNumero == driver.DocumentNumber,
                    cancellationToken);

            if (person is not null && !person.Ativo)
            {
                return Conflict(ConflictCodes.DriverPersonInactive);
            }

            // The stored name is not returned: the document alone must not reveal who it belongs to.
            // An active driver goes on to the more specific answer below.
            if (person is not null && !PersonNamePolicy.AreSimilar(person.Nome, driver.Name) &&
                !await dbContext.MotoristasInstitucionais.AnyAsync(
                    item => item.PessoaId == person.Id && item.Ativo, cancellationToken))
            {
                return Conflict(ConflictCodes.DriverDocumentHasAnotherName);
            }

            var isKnownDriver = person is not null &&
                await dbContext.MotoristasInstitucionais.AnyAsync(
                    item => item.PessoaId == person.Id, cancellationToken);
            var similarDrivers = isKnownDriver
                ? []
                : await FindDriversWithSimilarNameAsync(person?.Nome ?? driver.Name, cancellationToken);
            if (similarDrivers.Count > 0 && !driver.ConfirmPossibleDuplicate)
            {
                return new(
                    similarDrivers.Contains(true)
                        ? InstitutionalDriverStoreAuthorizationStatus.NameMatchesActiveDriver
                        : InstitutionalDriverStoreAuthorizationStatus.NameMatchesInactiveDriver,
                    null);
            }

            var personCreated = person is null;
            if (personCreated)
            {
                person = new Pessoa(driver.Name, driver.DocumentType, driver.DocumentNumber);
                dbContext.Pessoas.Add(person);
                await dbContext.SaveChangesAsync(cancellationToken);

                dbContext.Auditorias.Add(new Auditoria(
                    occurredAtUtc,
                    TipoAcaoAuditoria.Inclusao,
                    nameof(Pessoa),
                    person.Id,
                    actorUserId,
                    dadosNovos: JsonSerializer.Serialize(new
                    {
                        source = "institutional-driver-authorization"
                    }),
                    detalhes: "Person created for institutional driver authorization."));
            }

            var authorization = await dbContext.MotoristasInstitucionais
                .FromSqlInterpolated(
                    $"SELECT * FROM dbo.motoristas_institucionais WHERE pessoa_id = {person!.Id} FOR UPDATE")
                .SingleOrDefaultAsync(cancellationToken);

            var action = TipoAcaoAuditoria.Inclusao;
            if (authorization is null)
            {
                authorization = new MotoristaInstitucional(
                    person.Id,
                    actorUserId,
                    occurredAtUtc);
                dbContext.MotoristasInstitucionais.Add(authorization);
            }
            else if (authorization.Ativo)
            {
                return Conflict(ConflictCodes.DriverAlreadyActive);
            }
            else
            {
                authorization.Reativar(occurredAtUtc, actorUserId);
                action = TipoAcaoAuditoria.Alteracao;
            }

            await dbContext.SaveChangesAsync(cancellationToken);
            if (driver.RequestKey is { } requestKey)
            {
                dbContext.ChavesAutorizacaoMotorista.Add(new ChaveAutorizacaoMotorista(
                    actorUserId, requestKey, signature!, authorization.Id, occurredAtUtc));
            }

            dbContext.Auditorias.Add(CreateAuthorizationAudit(
                authorization,
                actorUserId,
                occurredAtUtc,
                action,
                active: true,
                possibleDuplicateConfirmed: similarDrivers.Count > 0));
            await dbContext.SaveChangesAsync(cancellationToken);
            await transaction.CommitAsync(cancellationToken);

            return new InstitutionalDriverStoreAuthorization(
                InstitutionalDriverStoreAuthorizationStatus.Success,
                Map(authorization, person));
        }
        catch (DbUpdateException exception)
            when (exception.InnerException is PostgresException
            {
                SqlState: PostgresErrorCodes.UniqueViolation
            })
        {
            await transaction.RollbackAsync(cancellationToken);
            return Conflict(ConflictCodes.DriverConcurrentConflict);
        }
    }

    public async Task<IReadOnlyList<InstitutionalDriverRecord>> ListAsync(
        bool active,
        CancellationToken cancellationToken) =>
        await (from authorization in dbContext.MotoristasInstitucionais.AsNoTracking()
               join person in dbContext.Pessoas.AsNoTracking()
                   on authorization.PessoaId equals person.Id
               where active ? authorization.Ativo && person.Ativo : !authorization.Ativo
               orderby person.Nome, authorization.Id
               select new InstitutionalDriverRecord(
                   authorization.Id,
                   person.Id,
                   person.Nome,
                   authorization.DataCriacao,
                   authorization.CriadoPorId,
                   authorization.DataAlteracao,
                   authorization.AtualizadoPorId))
            .ToListAsync(cancellationToken);

    public async Task<InstitutionalDriverStoreReactivationStatus> TryReactivateAsync(
        int driverId,
        bool confirmPossibleDuplicate,
        int actorUserId,
        DateTime occurredAtUtc,
        CancellationToken cancellationToken)
    {
        await using var transaction = await dbContext.Database.BeginTransactionAsync(
            cancellationToken);
        await LockAuthorizationsAsync(cancellationToken);
        var authorization = await dbContext.MotoristasInstitucionais
            .FromSqlInterpolated(
                $"SELECT * FROM dbo.motoristas_institucionais WHERE id = {driverId} FOR UPDATE")
            .SingleOrDefaultAsync(cancellationToken);

        if (authorization is null)
        {
            return InstitutionalDriverStoreReactivationStatus.NotFound;
        }

        if (authorization.Ativo)
        {
            return InstitutionalDriverStoreReactivationStatus.AlreadyActive;
        }

        var person = await dbContext.Pessoas.SingleAsync(
            item => item.Id == authorization.PessoaId, cancellationToken);
        if (!person.Ativo)
        {
            return InstitutionalDriverStoreReactivationStatus.PersonInactive;
        }

        // This driver is inactive, so an active match is always another person.
        var hasActiveHomonym = (await FindDriversWithSimilarNameAsync(
            person.Nome, cancellationToken)).Contains(true);
        if (hasActiveHomonym && !confirmPossibleDuplicate)
        {
            return InstitutionalDriverStoreReactivationStatus.NameMatchesActiveDriver;
        }

        authorization.Reativar(occurredAtUtc, actorUserId);
        dbContext.Auditorias.Add(CreateAuthorizationAudit(
            authorization,
            actorUserId,
            occurredAtUtc,
            TipoAcaoAuditoria.Alteracao,
            active: true,
            possibleDuplicateConfirmed: hasActiveHomonym));
        await dbContext.SaveChangesAsync(cancellationToken);
        await transaction.CommitAsync(cancellationToken);

        return InstitutionalDriverStoreReactivationStatus.Success;
    }

    public async Task<DeactivateInstitutionalDriverResult> TryDeactivateAsync(
        int driverId,
        int actorUserId,
        DateTime occurredAtUtc,
        CancellationToken cancellationToken)
    {
        await using var transaction = await dbContext.Database.BeginTransactionAsync(
            cancellationToken);

        var authorization = await dbContext.MotoristasInstitucionais
            .FromSqlInterpolated(
                $"SELECT * FROM dbo.motoristas_institucionais WHERE id = {driverId} FOR UPDATE")
            .SingleOrDefaultAsync(cancellationToken);

        if (authorization is null)
        {
            return new(DeactivateInstitutionalDriverStatus.NotFound);
        }

        if (!authorization.Ativo)
        {
            return new(DeactivateInstitutionalDriverStatus.Conflict);
        }

        authorization.Desativar(occurredAtUtc, actorUserId);
        dbContext.Auditorias.Add(CreateAuthorizationAudit(
            authorization,
            actorUserId,
            occurredAtUtc,
            TipoAcaoAuditoria.Alteracao,
            active: false));
        await dbContext.SaveChangesAsync(cancellationToken);
        await transaction.CommitAsync(cancellationToken);

        return new(DeactivateInstitutionalDriverStatus.Success);
    }

    /// <summary>
    /// What this person already authorized with the key, by creating or reactivating the driver, or null.
    /// The caller holds the authorization lock, so the first of two simultaneous requests is visible here;
    /// the primary key backs it up.
    /// </summary>
    private async Task<InstitutionalDriverStoreAuthorization?> FindAuthorizedAsync(
        Guid? requestKey, string? signature, int actorUserId, CancellationToken cancellationToken)
    {
        if (requestKey is null)
        {
            return null;
        }

        var stored = await (
            from request in dbContext.ChavesAutorizacaoMotorista.AsNoTracking()
            join authorization in dbContext.MotoristasInstitucionais.AsNoTracking()
                on request.MotoristaInstitucionalId equals authorization.Id
            join person in dbContext.Pessoas.AsNoTracking() on authorization.PessoaId equals person.Id
            where request.AutorId == actorUserId && request.ChaveRequisicao == requestKey
            select new { request.AssinaturaRequisicao, Authorization = authorization, Person = person })
            .SingleOrDefaultAsync(cancellationToken);
        if (stored is null)
        {
            return null;
        }

        if (stored.AssinaturaRequisicao != signature)
        {
            return Conflict(ConflictCodes.DriverRequestKeyReused);
        }

        // The response has no state field, so a success would read as an active authorization.
        return stored.Authorization.Ativo && stored.Person.Ativo
            ? new(InstitutionalDriverStoreAuthorizationStatus.AlreadyAuthorized,
                Map(stored.Authorization, stored.Person))
            : Conflict(ConflictCodes.DriverAlreadyInactive);
    }

    private Task<int> LockAuthorizationsAsync(CancellationToken cancellationToken) =>
        dbContext.Database.ExecuteSqlAsync(
            $"SELECT pg_advisory_xact_lock(hashtextextended('institutional-driver/authorize', 0))",
            cancellationToken);

    /// <summary>Returns the active state of each driver with a similar name.</summary>
    private async Task<IReadOnlyList<bool>> FindDriversWithSimilarNameAsync(
        string name, CancellationToken cancellationToken)
    {
        var drivers = await (
            from authorization in dbContext.MotoristasInstitucionais
            join person in dbContext.Pessoas on authorization.PessoaId equals person.Id
            select new { person.Nome, Active = authorization.Ativo && person.Ativo })
            .ToListAsync(cancellationToken);

        return [.. drivers
            .Where(item => PersonNamePolicy.AreSimilar(item.Nome, name))
            .Select(item => item.Active)];
    }

    private static Auditoria CreateAuthorizationAudit(
        MotoristaInstitucional authorization,
        int actorUserId,
        DateTime occurredAtUtc,
        TipoAcaoAuditoria action,
        bool active,
        bool possibleDuplicateConfirmed = false) =>
        new(
            occurredAtUtc,
            action,
            nameof(MotoristaInstitucional),
            authorization.Id,
            actorUserId,
            dadosAnteriores: action == TipoAcaoAuditoria.Alteracao
                ? JsonSerializer.Serialize(new { active = !active })
                : null,
            dadosNovos: possibleDuplicateConfirmed
                ? JsonSerializer.Serialize(new
                {
                    personId = authorization.PessoaId,
                    active,
                    possibleDuplicateConfirmed
                })
                : JsonSerializer.Serialize(new
                {
                    personId = authorization.PessoaId,
                    active
                }),
            detalhes: active
                ? "Institutional driver authorization granted."
                : "Institutional driver authorization revoked.");

    private static InstitutionalDriverRecord Map(
        MotoristaInstitucional authorization,
        Pessoa person) =>
        new(
            authorization.Id,
            person.Id,
            person.Nome,
            authorization.DataCriacao,
            authorization.CriadoPorId,
            authorization.DataAlteracao,
            authorization.AtualizadoPorId);

    private static InstitutionalDriverStoreAuthorization Conflict(string code) =>
        new(InstitutionalDriverStoreAuthorizationStatus.Conflict, null, code);
}
