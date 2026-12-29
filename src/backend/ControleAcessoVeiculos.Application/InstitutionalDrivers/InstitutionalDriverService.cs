namespace ControleAcessoVeiculos.Application.InstitutionalDrivers;

public sealed class InstitutionalDriverService(
    IInstitutionalDriverStore store,
    TimeProvider timeProvider)
{
    public async Task<AuthorizeInstitutionalDriverResult> AuthorizeAsync(
        AuthorizeInstitutionalDriverCommand command,
        int actorUserId,
        CancellationToken cancellationToken = default)
    {
        ArgumentOutOfRangeException.ThrowIfNegativeOrZero(actorUserId);

        var errors = Validate(command);

        if (errors.Count > 0)
        {
            return AuthorizeInstitutionalDriverResult.Invalid(errors);
        }

        var driver = new InstitutionalDriverData(
            command.Name!.Trim(),
            NormalizeOptional(command.DocumentType)?.ToUpperInvariant(),
            NormalizeOptional(command.DocumentNumber),
            command.ConfirmPossibleDuplicate,
            command.RequestKey);
        var stored = await store.TryAuthorizeAsync(
            driver,
            actorUserId,
            timeProvider.GetUtcNow().UtcDateTime,
            cancellationToken);

        return stored.Status switch
        {
            InstitutionalDriverStoreAuthorizationStatus.Success =>
                AuthorizeInstitutionalDriverResult.Success(stored.Driver!),
            InstitutionalDriverStoreAuthorizationStatus.AlreadyAuthorized =>
                AuthorizeInstitutionalDriverResult.AlreadyAuthorized(stored.Driver!),
            InstitutionalDriverStoreAuthorizationStatus.NameMatchesActiveDriver =>
                AuthorizeInstitutionalDriverResult.PossibleDuplicate(hasActiveDriver: true),
            InstitutionalDriverStoreAuthorizationStatus.NameMatchesInactiveDriver =>
                AuthorizeInstitutionalDriverResult.PossibleDuplicate(hasActiveDriver: false),
            _ => AuthorizeInstitutionalDriverResult.Conflict(stored.ConflictCode)
        };
    }

    public Task<IReadOnlyList<InstitutionalDriverRecord>> ListActiveAsync(
        CancellationToken cancellationToken = default) =>
        store.ListAsync(active: true, cancellationToken);

    public Task<IReadOnlyList<InstitutionalDriverRecord>> ListInactiveAsync(
        CancellationToken cancellationToken = default) =>
        store.ListAsync(active: false, cancellationToken);

    public async Task<ReactivateInstitutionalDriverResult> ReactivateAsync(
        int driverId,
        bool confirmPossibleDuplicate,
        int actorUserId,
        CancellationToken cancellationToken = default)
    {
        ArgumentOutOfRangeException.ThrowIfNegativeOrZero(driverId);
        ArgumentOutOfRangeException.ThrowIfNegativeOrZero(actorUserId);

        var status = await store.TryReactivateAsync(
            driverId,
            confirmPossibleDuplicate,
            actorUserId,
            timeProvider.GetUtcNow().UtcDateTime,
            cancellationToken);

        return status switch
        {
            InstitutionalDriverStoreReactivationStatus.Success =>
                new(ReactivateInstitutionalDriverStatus.Success, new Dictionary<string, string[]>()),
            InstitutionalDriverStoreReactivationStatus.NotFound =>
                new(ReactivateInstitutionalDriverStatus.NotFound, new Dictionary<string, string[]>()),
            InstitutionalDriverStoreReactivationStatus.NameMatchesActiveDriver =>
                ReactivateInstitutionalDriverResult.Conflict(
                    ConflictCodes.DriverNameMatchesActive, "possibleDuplicate",
                    "Já existe um motorista ativo com este nome. Confirme somente se for outra pessoa."),
            InstitutionalDriverStoreReactivationStatus.PersonInactive =>
                ReactivateInstitutionalDriverResult.Conflict(
                    ConflictCodes.DriverPersonInactive, "driver",
                    "A pessoa está inativa e não pode ser reativada como motorista."),
            _ => ReactivateInstitutionalDriverResult.Conflict(
                ConflictCodes.DriverAlreadyActive, "driver",
                "O motorista já está ativo.")
        };
    }

    public Task<DeactivateInstitutionalDriverResult> DeactivateAsync(
        int driverId,
        int actorUserId,
        CancellationToken cancellationToken = default)
    {
        ArgumentOutOfRangeException.ThrowIfNegativeOrZero(driverId);
        ArgumentOutOfRangeException.ThrowIfNegativeOrZero(actorUserId);

        return store.TryDeactivateAsync(
            driverId,
            actorUserId,
            timeProvider.GetUtcNow().UtcDateTime,
            cancellationToken);
    }

    private static Dictionary<string, string[]> Validate(
        AuthorizeInstitutionalDriverCommand command)
    {
        var errors = new Dictionary<string, string[]>();

        if (string.IsNullOrWhiteSpace(command.Name) || command.Name.Trim().Length > 200)
        {
            errors["name"] = ["O nome é obrigatório e deve possuir até 200 caracteres."];
        }

        var hasDocumentType = !string.IsNullOrWhiteSpace(command.DocumentType);
        var hasDocumentNumber = !string.IsNullOrWhiteSpace(command.DocumentNumber);

        if (hasDocumentType != hasDocumentNumber ||
            command.DocumentType?.Trim().Length > 10 ||
            command.DocumentNumber?.Trim().Length > 20)
        {
            errors["document"] =
                ["Tipo e número do documento devem ser informados juntos e respeitar os limites de 10 e 20 caracteres."];
        }

        if (command.RequestKey == Guid.Empty)
        {
            errors["requestKey"] = ["Informe uma chave de requisição válida."];
        }

        return errors;
    }

    private static string? NormalizeOptional(string? value) =>
        string.IsNullOrWhiteSpace(value) ? null : value.Trim();
}
