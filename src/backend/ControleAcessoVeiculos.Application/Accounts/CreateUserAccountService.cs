using System.Net.Mail;
using ControleAcessoVeiculos.Application.Authentication;
using ControleAcessoVeiculos.Application.Authorization;
using ControleAcessoVeiculos.Domain.Entities;
using ControleAcessoVeiculos.Domain.Enums;

namespace ControleAcessoVeiculos.Application.Accounts;

public sealed class CreateUserAccountService(
    IUserAccountStore userAccountStore,
    IPasswordHashService passwordHashService,
    ITemporaryCredentialGenerator temporaryCredentialGenerator,
    TemporaryCredentialPolicy temporaryCredentialPolicy,
    AuthenticationMethodPolicy authenticationMethodPolicy,
    TimeProvider timeProvider)
{
    public Task<CreateUserAccountResult> CreateAsync(
        CreateUserAccountCommand command,
        int actorUserId,
        CancellationToken cancellationToken = default)
    {
        ArgumentOutOfRangeException.ThrowIfNegativeOrZero(actorUserId);
        return CreateAsync(
            command,
            new AccountCreationAudit(
                actorUserId,
                timeProvider.GetUtcNow().UtcDateTime,
                AccountCreationOrigin.Administration),
            cancellationToken);
    }

    public Task<CreateUserAccountResult> BootstrapAsync(
        CreateUserAccountCommand command,
        CancellationToken cancellationToken = default) =>
        CreateAsync(
            command,
            new AccountCreationAudit(
                null,
                timeProvider.GetUtcNow().UtcDateTime,
                AccountCreationOrigin.Bootstrap),
            cancellationToken);

    private async Task<CreateUserAccountResult> CreateAsync(
        CreateUserAccountCommand command,
        AccountCreationAudit audit,
        CancellationToken cancellationToken = default)
    {
        var errors = Validate(command, audit.Origin);

        if (errors.Count > 0)
        {
            return CreateUserAccountResult.Invalid(errors);
        }

        var normalizedEmail = Usuario.NormalizarEmail(command.Email);
        var isAdministrativeCreation =
            audit.Origin == AccountCreationOrigin.Administration;
        var authenticationMethod =
            authenticationMethodPolicy.OperationalGoogleOnly &&
            command.ProfileName != ProfileNames.Administrator
                ? MetodoAutenticacao.Google
                : MetodoAutenticacao.Local;
        var generatedCredential = isAdministrativeCreation &&
            authenticationMethod == MetodoAutenticacao.Local
            ? temporaryCredentialGenerator.Create()
            : null;
        var password = generatedCredential ?? command.Password;
        var passwordHash = authenticationMethod == MetodoAutenticacao.Local
            ? passwordHashService.Hash(password!)
            : null;
        var temporaryCredentialExpiresAtUtc = generatedCredential is not null
            ? audit.OccurredAtUtc.Add(temporaryCredentialPolicy.Lifetime)
            : (DateTime?)null;
        var createdAccount = await userAccountStore.TryCreateAsync(
            command.Name.Trim(),
            normalizedEmail,
            passwordHash,
            command.ProfileName,
            authenticationMethod,
            temporaryCredentialExpiresAtUtc,
            audit,
            cancellationToken);

        return createdAccount is null
            ? CreateUserAccountResult.Conflict(
                "email",
                "Já existe uma conta ou pessoa cadastrada com este e-mail.")
            : CreateUserAccountResult.Success(
                createdAccount.UserId,
                createdAccount.Email,
                createdAccount.ProfileName,
                createdAccount.AuthenticationMethod,
                generatedCredential,
                temporaryCredentialExpiresAtUtc);
    }

    private static Dictionary<string, string[]> Validate(
        CreateUserAccountCommand command,
        AccountCreationOrigin origin)
    {
        var errors = new Dictionary<string, string[]>();

        if (string.IsNullOrWhiteSpace(command.Name) || command.Name.Trim().Length > 200)
        {
            errors["name"] = ["O nome é obrigatório e deve possuir até 200 caracteres."];
        }
        else if (command.Name.AsSpan().ContainsAny('\0', '\uFFFD'))
        {
            // The bootstrap reads the terminal, which can damage an accent, and skips the HTTP check.
            errors["name"] = ["O nome tem um caractere ilegível. Digite o nome novamente."];
        }

        var normalizedEmail = command.Email?.Trim() ?? string.Empty;

        if (normalizedEmail.Length > 254 ||
            !MailAddress.TryCreate(normalizedEmail, out var parsedEmail) ||
            !string.Equals(parsedEmail.Address, normalizedEmail, StringComparison.OrdinalIgnoreCase))
        {
            errors["email"] = ["Informe um e-mail válido com até 254 caracteres."];
        }

        if (origin == AccountCreationOrigin.Administration &&
            command.Password is not null)
        {
            errors["password"] =
                ["Não informe senha: o servidor gera a credencial temporária."];
        }
        else if (origin == AccountCreationOrigin.Bootstrap &&
            (string.IsNullOrWhiteSpace(command.Password) ||
             command.Password.Length is < 12 or > 128))
        {
            errors["password"] = ["A senha deve possuir entre 12 e 128 caracteres."];
        }

        if (origin == AccountCreationOrigin.Bootstrap &&
            command.ProfileName != ProfileNames.Administrator)
        {
            errors["profileName"] =
                ["O bootstrap cria exclusivamente a conta Administrador local."];
        }

        if (!ProfileNames.Supported.Contains(command.ProfileName))
        {
            errors["profileName"] = ["O perfil informado não pertence ao conjunto preliminar do MVP."];
        }

        return errors;
    }
}
