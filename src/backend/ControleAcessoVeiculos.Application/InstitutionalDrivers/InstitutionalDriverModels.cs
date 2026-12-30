namespace ControleAcessoVeiculos.Application.InstitutionalDrivers;

public sealed record AuthorizeInstitutionalDriverCommand(
    string? Name,
    string? DocumentType = null,
    string? DocumentNumber = null,
    bool ConfirmPossibleDuplicate = false,
    Guid? RequestKey = null);

public sealed record InstitutionalDriverData(
    string Name,
    string? DocumentType,
    string? DocumentNumber,
    bool ConfirmPossibleDuplicate,
    Guid? RequestKey = null);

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
    AlreadyAuthorized,
    Invalid,
    Conflict
}

public sealed record AuthorizeInstitutionalDriverResult(
    AuthorizeInstitutionalDriverStatus Status,
    InstitutionalDriverRecord? Driver,
    IReadOnlyDictionary<string, string[]> Errors,
    string? Code = null)
{
    public static AuthorizeInstitutionalDriverResult Success(
        InstitutionalDriverRecord driver) =>
        new(
            AuthorizeInstitutionalDriverStatus.Success,
            driver,
            new Dictionary<string, string[]>());

    public static AuthorizeInstitutionalDriverResult AlreadyAuthorized(
        InstitutionalDriverRecord driver) =>
        new(
            AuthorizeInstitutionalDriverStatus.AlreadyAuthorized,
            driver,
            new Dictionary<string, string[]>());

    public static AuthorizeInstitutionalDriverResult Invalid(
        IReadOnlyDictionary<string, string[]> errors) =>
        new(AuthorizeInstitutionalDriverStatus.Invalid, null, errors);

    public static AuthorizeInstitutionalDriverResult Conflict(string? code = null) =>
        new(
            AuthorizeInstitutionalDriverStatus.Conflict,
            null,
            code switch
            {
                ConflictCodes.DriverDocumentHasAnotherName => new Dictionary<string, string[]>
                {
                    ["documentNumber"] =
                        ["Este documento já está cadastrado com outro nome. Confira o número. Se estiver certo, procure a pessoa nos motoristas desativados ou autorize sem o documento."]
                },
                ConflictCodes.DriverRequestKeyReused => new Dictionary<string, string[]>
                {
                    ["requestKey"] = ["Esta chave já foi usada para autorizar um motorista com outros dados."]
                },
                ConflictCodes.DriverAlreadyInactive => new Dictionary<string, string[]>
                {
                    ["driver"] =
                        ["Este motorista já foi autorizado e depois desativado. Procure a pessoa nos motoristas desativados."]
                },
                _ => new Dictionary<string, string[]>
                {
                    ["driver"] =
                        ["A pessoa está inativa ou já possui uma autorização ativa."]
                }
            },
            code);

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
            },
            hasActiveDriver
                ? ConflictCodes.DriverNameMatchesActive
                : ConflictCodes.DriverNameMatchesInactive);
}

public enum InstitutionalDriverStoreAuthorizationStatus
{
    Success,
    AlreadyAuthorized,
    Conflict,
    NameMatchesActiveDriver,
    NameMatchesInactiveDriver
}

public sealed record InstitutionalDriverStoreAuthorization(
    InstitutionalDriverStoreAuthorizationStatus Status,
    InstitutionalDriverRecord? Driver,
    string? ConflictCode = null);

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
    IReadOnlyDictionary<string, string[]> Errors,
    string? Code = null)
{
    public static ReactivateInstitutionalDriverResult Conflict(string code, string field, string message) =>
        new(
            ReactivateInstitutionalDriverStatus.Conflict,
            new Dictionary<string, string[]> { [field] = [message] },
            code);
}
