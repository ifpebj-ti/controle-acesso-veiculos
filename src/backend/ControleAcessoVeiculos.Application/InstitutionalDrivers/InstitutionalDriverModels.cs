namespace ControleAcessoVeiculos.Application.InstitutionalDrivers;

public sealed record AuthorizeInstitutionalDriverCommand(
    string? Name,
    string? DocumentType = null,
    string? DocumentNumber = null,
    bool ConfirmPossibleDuplicate = false);

public sealed record InstitutionalDriverData(
    string Name,
    string? DocumentType,
    string? DocumentNumber,
    bool ConfirmPossibleDuplicate);

public sealed record InstitutionalDriverRecord(
    int Id,
    int PersonId,
    string Name,
    DateTime AuthorizedAtUtc,
    int AuthorizedById,
    DateTime? UpdatedAtUtc,
    int? UpdatedById);

public enum AuthorizeInstitutionalDriverStatus
{
    Success,
    Invalid,
    Conflict
}

public sealed record AuthorizeInstitutionalDriverResult(
    AuthorizeInstitutionalDriverStatus Status,
    InstitutionalDriverRecord? Driver,
    IReadOnlyDictionary<string, string[]> Errors)
{
    public static AuthorizeInstitutionalDriverResult Success(
        InstitutionalDriverRecord driver) =>
        new(
            AuthorizeInstitutionalDriverStatus.Success,
            driver,
            new Dictionary<string, string[]>());

    public static AuthorizeInstitutionalDriverResult Invalid(
        IReadOnlyDictionary<string, string[]> errors) =>
        new(AuthorizeInstitutionalDriverStatus.Invalid, null, errors);

    public static AuthorizeInstitutionalDriverResult Conflict() =>
        new(
            AuthorizeInstitutionalDriverStatus.Conflict,
            null,
            new Dictionary<string, string[]>
            {
                ["driver"] =
                    ["A pessoa está inativa ou já possui uma autorização ativa."]
            });

    public static AuthorizeInstitutionalDriverResult PossibleDuplicate(
        bool hasActiveDriver) =>
        new(
            AuthorizeInstitutionalDriverStatus.Conflict,
            null,
            new Dictionary<string, string[]>
            {
                ["possibleDuplicate"] =
                    [hasActiveDriver
                        ? "Já existe um motorista ativo com este nome. Confirme somente se for outra pessoa."
                        : "Já existe um motorista desativado com este nome. Reative o cadastro existente ou confirme se for outra pessoa."]
            });
}

public enum InstitutionalDriverStoreAuthorizationStatus
{
    Success,
    Conflict,
    NameMatchesActiveDriver,
    NameMatchesInactiveDriver
}

public sealed record InstitutionalDriverStoreAuthorization(
    InstitutionalDriverStoreAuthorizationStatus Status,
    InstitutionalDriverRecord? Driver);

public enum DeactivateInstitutionalDriverStatus
{
    Success,
    NotFound,
    Conflict
}

public sealed record DeactivateInstitutionalDriverResult(
    DeactivateInstitutionalDriverStatus Status);

public enum InstitutionalDriverStoreReactivationStatus
{
    Success,
    NotFound,
    AlreadyActive,
    PersonInactive,
    NameMatchesActiveDriver
}

public enum ReactivateInstitutionalDriverStatus
{
    Success,
    NotFound,
    Conflict
}

public sealed record ReactivateInstitutionalDriverResult(
    ReactivateInstitutionalDriverStatus Status,
    IReadOnlyDictionary<string, string[]> Errors)
{
    public static ReactivateInstitutionalDriverResult Conflict(string field, string message) =>
        new(
            ReactivateInstitutionalDriverStatus.Conflict,
            new Dictionary<string, string[]> { [field] = [message] });
}
