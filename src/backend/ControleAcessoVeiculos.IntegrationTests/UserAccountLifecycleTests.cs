using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json;
using ControleAcessoVeiculos.Application.Authentication;
using ControleAcessoVeiculos.Application.Authorization;
using ControleAcessoVeiculos.Domain.Entities;
using ControleAcessoVeiculos.Domain.Enums;
using ControleAcessoVeiculos.Infrastructure.Data;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;

namespace ControleAcessoVeiculos.IntegrationTests;

[Collection(IntegrationTestCollection.Name)]
public sealed class UserAccountLifecycleTests(ApiFactory factory)
{
    private const string Password = "Test-only-password-123!";

    [Theory]
    [InlineData(false)]
    [InlineData(true)]
    public async Task AdministratorCanSearchPaginatedAccountsWithoutPasswordHashes(bool googleLinked)
    {
        var administrator = await CreateUserAsync(ProfileNames.Administrator);
        var target = await CreateUserAsync(ProfileNames.Doorman);
        if (googleLinked)
        {
            using var scope = factory.Services.CreateScope();
            var db = scope.ServiceProvider.GetRequiredService<ControleAcessoVeiculosDbContext>();
            var user = await db.Usuarios.SingleAsync(item => item.Id == target.Id,
                TestContext.Current.CancellationToken);
            user.VincularIdentidadeGoogle($"fictional-subject-{Guid.NewGuid():N}", DateTime.UtcNow);
            await db.SaveChangesAsync(TestContext.Current.CancellationToken);
        }
        using var client = factory.CreateClient();
        await AuthenticateClientAsync(client, administrator.Email);

        var response = await client.GetAsync($"/users?search={Uri.EscapeDataString(target.Email.ToUpperInvariant())}&active=true&page=1&pageSize=10", TestContext.Current.CancellationToken);
        var json = await response.Content.ReadAsStringAsync(TestContext.Current.CancellationToken);
        var result = JsonSerializer.Deserialize<PagedUsersResponse>(json, JsonOptions);

        response.EnsureSuccessStatusCode();
        Assert.NotNull(result);
        var account = Assert.Single(result.Items);
        Assert.Equal(target.Id, account.Id);
        Assert.Equal(target.Email, account.Email);
        Assert.Equal(ProfileNames.Doorman, account.ProfileName);
        Assert.True(account.Active);
        Assert.Equal(1, result.TotalCount);
        using var document = JsonDocument.Parse(json);
        var item = Assert.Single(document.RootElement.GetProperty("items").EnumerateArray());
        Assert.Equal(JsonValueKind.String, item.GetProperty("authenticationMethod").ValueKind);
        Assert.Equal(googleLinked ? "Google" : "Local", item.GetProperty("authenticationMethod").GetString());
        Assert.Equal(googleLinked, item.GetProperty("externalIdentityLinked").GetBoolean());
        Assert.Equal(1, document.RootElement.GetProperty("page").GetInt32());
        Assert.Equal(10, document.RootElement.GetProperty("pageSize").GetInt32());
        Assert.Equal(1, document.RootElement.GetProperty("totalPages").GetInt32());
        Assert.Equal(new[]
        {
            "active", "authenticationMethod", "createdAtUtc", "email", "externalIdentityLinked",
            "id", "lockedUntilUtc", "name", "profileName", "requiresPasswordChange",
            "temporaryCredentialExpiresAtUtc", "updatedAtUtc"
        }.Order(), item.EnumerateObject().Select(property => property.Name).Order());
        Assert.DoesNotContain("googleSubject", json, StringComparison.OrdinalIgnoreCase);
        Assert.DoesNotContain("senhaHash", json, StringComparison.OrdinalIgnoreCase);
        Assert.DoesNotContain("passwordHash", json, StringComparison.OrdinalIgnoreCase);
        Assert.DoesNotContain("hash", json, StringComparison.OrdinalIgnoreCase);
    }

    [Theory]
    [InlineData("%00")]
    [InlineData("Conta%00Teste")]
    public async Task AccountSearchRejectsNullCharacter(string encodedSearch)
    {
        var administrator = await CreateUserAsync(ProfileNames.Administrator);
        using var client = factory.CreateClient();
        await AuthenticateClientAsync(client, administrator.Email);

        var response = await client.GetAsync(
            $"/users?search={encodedSearch}", TestContext.Current.CancellationToken);

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        var json = await response.Content.ReadAsStringAsync(TestContext.Current.CancellationToken);
        Assert.Contains("search", json);
        Assert.DoesNotContain("Conta", json);
    }

    [Theory]
    [InlineData(ProfileNames.Doorman)]
    [InlineData(ProfileNames.SecurityGuard)]
    [InlineData(ProfileNames.TransportationDepartment)]
    public async Task NonAdministratorCannotSearchAccounts(string profileName)
    {
        var user = await CreateUserAsync(profileName);
        using var client = factory.CreateClient();
        await AuthenticateClientAsync(client, user.Email);

        var response = await client.GetAsync("/users", TestContext.Current.CancellationToken);

        Assert.Equal(HttpStatusCode.Forbidden, response.StatusCode);
    }

    [Fact]
    public async Task AccountListCarriesTheServerTime()
    {
        var administrator = await CreateUserAsync(ProfileNames.Administrator);
        using var client = factory.CreateClient();
        await AuthenticateClientAsync(client, administrator.Email);
        var before = DateTime.UtcNow;

        var response = await client.GetAsync("/users", TestContext.Current.CancellationToken);

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        var serverTime = DateTime.Parse(
            Assert.Single(response.Headers.GetValues("X-Server-Time")),
            System.Globalization.CultureInfo.InvariantCulture,
            System.Globalization.DateTimeStyles.RoundtripKind);
        Assert.Equal(DateTimeKind.Utc, serverTime.Kind);
        Assert.InRange(serverTime, before.AddSeconds(-1), DateTime.UtcNow.AddSeconds(1));
    }

    [Fact]
    public async Task DeactivationAndSecureReactivationNeverRestoreThePreviousPassword()
    {
        var administrator = await CreateUserAsync(ProfileNames.Administrator);
        var target = await CreateUserAsync(ProfileNames.Doorman);
        using var administratorClient = factory.CreateClient();
        using var targetClient = factory.CreateClient();
        await AuthenticateClientAsync(administratorClient, administrator.Email);
        await AuthenticateClientAsync(targetClient, target.Email);

        var deactivation = await administratorClient.DeleteAsync($"/users/{target.Id}", TestContext.Current.CancellationToken);
        Assert.Equal(HttpStatusCode.NoContent, deactivation.StatusCode);

        var requestWithExistingToken = await targetClient.GetAsync("/access-records/open", TestContext.Current.CancellationToken);
        Assert.Equal(HttpStatusCode.Unauthorized, requestWithExistingToken.StatusCode);

        using (var deactivationScope = factory.Services.CreateScope())
        {
            var deactivationContext = deactivationScope.ServiceProvider
                .GetRequiredService<ControleAcessoVeiculosDbContext>();
            var session = await deactivationContext.SessoesAutenticacao
                .AsNoTracking()
                .SingleAsync(item => item.UsuarioId == target.Id, cancellationToken: TestContext.Current.CancellationToken);
            Assert.NotNull(session.RevogadaEm);
            Assert.Equal(
                MotivoRevogacaoSessao.ContaDesativada,
                session.MotivoRevogacao);
        }

        using var loginClient = factory.CreateClient();
        var inactiveLogin = await loginClient.PostAsJsonAsync("/auth/login", new
        {
            email = target.Email,
            password = Password
        }, cancellationToken: TestContext.Current.CancellationToken);
        Assert.Equal(HttpStatusCode.Unauthorized, inactiveLogin.StatusCode);

        var reactivation = await administratorClient.PostAsync($"/users/{target.Id}/reactivation", content: null, cancellationToken: TestContext.Current.CancellationToken);
        await ConflictAssert.HasCodeAsync(reactivation, "local_reactivation_requires_credential_reset");
        Assert.False(await IsUserActiveAsync(target.Id));
        var secureReactivation = await administratorClient.PostAsJsonAsync(
            $"/users/{target.Id}/reactivation-with-reset",
            new { reason = "SuspeitaComprometimento" }, TestContext.Current.CancellationToken);
        Assert.Equal(HttpStatusCode.OK, secureReactivation.StatusCode);
        Assert.True(secureReactivation.Headers.CacheControl?.NoStore);
        var credentialBody = await secureReactivation.Content.ReadFromJsonAsync<JsonElement>(
            TestContext.Current.CancellationToken);
        var temporaryCredential = credentialBody.GetProperty("temporaryCredential").GetString();
        Assert.False(string.IsNullOrWhiteSpace(temporaryCredential));
        Assert.True(credentialBody.GetProperty("temporaryCredentialExpiresAtUtc").GetDateTime() > DateTime.UtcNow);

        var restoredLogin = await loginClient.PostAsJsonAsync("/auth/login", new
        {
            email = target.Email,
            password = Password
        }, cancellationToken: TestContext.Current.CancellationToken);
        Assert.Equal(HttpStatusCode.Unauthorized, restoredLogin.StatusCode);
        var staleAccess = await targetClient.GetAsync("/access-records/open", TestContext.Current.CancellationToken);
        Assert.Equal(HttpStatusCode.Unauthorized, staleAccess.StatusCode);
        var temporaryLogin = await loginClient.PostAsJsonAsync("/auth/login", new
        {
            email = target.Email,
            password = temporaryCredential
        }, TestContext.Current.CancellationToken);
        Assert.Equal(HttpStatusCode.OK, temporaryLogin.StatusCode);
        var restricted = await temporaryLogin.Content.ReadFromJsonAsync<JsonElement>(TestContext.Current.CancellationToken);
        Assert.True(restricted.GetProperty("user").GetProperty("requiresPasswordChange").GetBoolean());
        var secondUse = await loginClient.PostAsJsonAsync("/auth/login", new
        {
            email = target.Email,
            password = temporaryCredential
        }, TestContext.Current.CancellationToken);
        Assert.Equal(HttpStatusCode.Unauthorized, secondUse.StatusCode);

        using var scope = factory.Services.CreateScope();
        var dbContext = scope.ServiceProvider.GetRequiredService<ControleAcessoVeiculosDbContext>();
        var audits = await dbContext.Auditorias
            .AsNoTracking()
            .Where(item =>
                item.Entidade == nameof(Usuario) &&
                item.RegistroId == target.Id &&
                item.TipoAcao == TipoAcaoAuditoria.Alteracao)
            .OrderBy(item => item.Id)
            .ToListAsync(cancellationToken: TestContext.Current.CancellationToken);

        Assert.Equal(2, audits.Count);
        Assert.All(audits, audit => Assert.Equal(administrator.Id, audit.UsuarioId));
        using (var deactivationState = JsonDocument.Parse(audits[0].DadosNovos!))
        {
            Assert.False(deactivationState.RootElement.GetProperty("active").GetBoolean());
        }

        using (var reactivationState = JsonDocument.Parse(audits[1].DadosNovos!))
        {
            Assert.True(reactivationState.RootElement.GetProperty("active").GetBoolean());
        }

        var auditText = string.Join(' ', audits.SelectMany(audit =>
            new[] { audit.DadosAnteriores, audit.DadosNovos, audit.Detalhes }));
        Assert.DoesNotContain(target.Email, auditText);
        Assert.DoesNotContain(temporaryCredential!, auditText);
        Assert.DoesNotContain("passwordHash", auditText, StringComparison.OrdinalIgnoreCase);
        using var oldState = JsonDocument.Parse(audits[1].DadosAnteriores!);
        using var newState = JsonDocument.Parse(audits[1].DadosNovos!);
        Assert.Equal(oldState.RootElement.GetProperty("credentialVersion").GetInt32() + 1,
            newState.RootElement.GetProperty("credentialVersion").GetInt32());
    }

    [Fact]
    public async Task AdministratorCannotDeactivateOwnAccount()
    {
        var administrator = await CreateUserAsync(ProfileNames.Administrator);
        using var client = factory.CreateClient();
        await AuthenticateClientAsync(client, administrator.Email);

        var response = await client.DeleteAsync($"/users/{administrator.Id}", TestContext.Current.CancellationToken);

        await ConflictAssert.HasCodeAsync(response, "account_own_deactivation");
        Assert.True(await IsUserActiveAsync(administrator.Id));
    }

    [Fact]
    public async Task ConcurrentDeactivationKeepsOneAdministratorActive()
    {
        var first = await CreateUserAsync(ProfileNames.Administrator);
        var second = await CreateUserAsync(ProfileNames.Administrator);
        using var firstClient = factory.CreateClient();
        using var secondClient = factory.CreateClient();
        await AuthenticateClientAsync(firstClient, first.Email);
        await AuthenticateClientAsync(secondClient, second.Email);

        var temporarilyInactiveIds = await DeactivateOtherAdministratorsAsync(first.Id, second.Id);
        try
        {
            var responses = await Task.WhenAll(
                firstClient.DeleteAsync(
                    $"/users/{second.Id}",
                    TestContext.Current.CancellationToken),
                secondClient.DeleteAsync(
                    $"/users/{first.Id}",
                    TestContext.Current.CancellationToken));

            Assert.Equal(1, responses.Count(response =>
                response.StatusCode == HttpStatusCode.NoContent));
            Assert.Equal(1, responses.Count(response =>
                response.StatusCode is HttpStatusCode.Conflict or HttpStatusCode.Unauthorized));
            Assert.Equal(1, await CountActiveAdministratorsAsync(first.Id, second.Id));
        }
        finally
        {
            await ReactivateUsersDirectlyAsync(
                temporarilyInactiveIds.Append(first.Id).Append(second.Id));
        }
    }

    [Fact]
    public async Task AuditFailureRollsBackAccountDeactivation()
    {
        var administrator = await CreateUserAsync(ProfileNames.Administrator);
        var target = await CreateUserAsync(ProfileNames.Doorman);
        using var client = factory.CreateClient();
        await AuthenticateClientAsync(client, administrator.Email);

        await InstallRejectingAccountAuditTriggerAsync();
        try
        {
            var response = await client.DeleteAsync($"/users/{target.Id}", TestContext.Current.CancellationToken);
            Assert.Equal(HttpStatusCode.InternalServerError, response.StatusCode);
        }
        finally
        {
            await RemoveRejectingAccountAuditTriggerAsync();
        }

        Assert.True(await IsUserActiveAsync(target.Id));
        using var scope = factory.Services.CreateScope();
        var dbContext = scope.ServiceProvider.GetRequiredService<ControleAcessoVeiculosDbContext>();
        Assert.Equal(0, await dbContext.Auditorias.CountAsync(item =>
            item.Entidade == nameof(Usuario) &&
            item.RegistroId == target.Id &&
            item.TipoAcao == TipoAcaoAuditoria.Alteracao, cancellationToken: TestContext.Current.CancellationToken));
    }

    [Fact]
    public async Task AdministratorPromotionChangesAuthenticationBoundaryAndRevokesSessions()
    {
        var administrator = await CreateUserAsync(ProfileNames.Administrator);
        var target = await CreateUserAsync(ProfileNames.Doorman);
        using var administratorClient = factory.CreateClient();
        using var targetClient = factory.CreateClient();
        await AuthenticateClientAsync(administratorClient, administrator.Email);
        await AuthenticateClientAsync(targetClient, target.Email);

        var response = await administratorClient.PutAsJsonAsync(
            $"/users/{target.Id}/profile",
            new
            {
                profileName = ProfileNames.Administrator,
                reason = "Promoção autorizada para apoio administrativo temporário."
            },
            TestContext.Current.CancellationToken);
        var body = await response.Content.ReadFromJsonAsync<ChangeProfileResponse>(
            cancellationToken: TestContext.Current.CancellationToken);

        response.EnsureSuccessStatusCode();
        Assert.NotNull(body);
        Assert.Equal(ProfileNames.Doorman, body.PreviousProfileName);
        Assert.Equal(ProfileNames.Administrator, body.CurrentProfileName);
        Assert.Equal(nameof(MetodoAutenticacao.Local), body.AuthenticationMethod);
        Assert.False(string.IsNullOrWhiteSpace(body.TemporaryCredential));
        Assert.True(body.TemporaryCredentialExpiresAtUtc > DateTime.UtcNow);

        var requestWithPreviousSession = await targetClient.GetAsync(
            "/access-records/open",
            TestContext.Current.CancellationToken);
        Assert.Equal(HttpStatusCode.Unauthorized, requestWithPreviousSession.StatusCode);

        using var scope = factory.Services.CreateScope();
        var dbContext = scope.ServiceProvider
            .GetRequiredService<ControleAcessoVeiculosDbContext>();
        var updated = await dbContext.Usuarios
            .AsNoTracking()
            .SingleAsync(item => item.Id == target.Id,
                cancellationToken: TestContext.Current.CancellationToken);
        var profileName = await dbContext.Perfis
            .Where(item => item.Id == updated.PerfilId)
            .Select(item => item.Nome)
            .SingleAsync(cancellationToken: TestContext.Current.CancellationToken);
        var session = await dbContext.SessoesAutenticacao
            .AsNoTracking()
            .SingleAsync(item => item.UsuarioId == target.Id,
                cancellationToken: TestContext.Current.CancellationToken);
        var audit = await dbContext.Auditorias
            .AsNoTracking()
            .Where(item =>
                item.Entidade == nameof(Usuario) &&
                item.RegistroId == target.Id &&
                item.UsuarioId == administrator.Id)
            .OrderByDescending(item => item.Id)
            .FirstAsync(cancellationToken: TestContext.Current.CancellationToken);

        Assert.Equal(ProfileNames.Administrator, profileName);
        Assert.Equal(MetodoAutenticacao.Local, updated.MetodoAutenticacao);
        Assert.True(updated.TrocaSenhaObrigatoria);
        Assert.NotNull(updated.SenhaHash);
        Assert.Null(updated.GoogleSubject);
        Assert.Equal(MotivoRevogacaoSessao.MetodoAutenticacaoAlterado,
            session.MotivoRevogacao);
        Assert.DoesNotContain(body.TemporaryCredential!, audit.DadosNovos!);
        Assert.Contains("Promoção autorizada", audit.DadosNovos!);
    }

    [Theory]
    [InlineData(ProfileNames.Doorman)]
    [InlineData(ProfileNames.SecurityGuard)]
    [InlineData(ProfileNames.TransportationDepartment)]
    public async Task OperationalUserCannotChangeAnotherAccountProfile(string operatorProfileName)
    {
        var operatorUser = await CreateUserAsync(operatorProfileName);
        var target = await CreateUserAsync(ProfileNames.SecurityGuard);
        using var client = factory.CreateClient();
        await AuthenticateClientAsync(client, operatorUser.Email);

        var response = await client.PutAsJsonAsync(
            $"/users/{target.Id}/profile",
            new
            {
                profileName = ProfileNames.TransportationDepartment,
                reason = "Tentativa sem autorização administrativa."
            },
            TestContext.Current.CancellationToken);

        Assert.Equal(HttpStatusCode.Forbidden, response.StatusCode);
        using var scope = factory.Services.CreateScope();
        var dbContext = scope.ServiceProvider
            .GetRequiredService<ControleAcessoVeiculosDbContext>();
        var profileName = await dbContext.Usuarios
            .Where(user => user.Id == target.Id)
            .Join(
                dbContext.Perfis,
                user => user.PerfilId,
                profile => profile.Id,
                (_, profile) => profile.Nome)
            .SingleAsync(cancellationToken: TestContext.Current.CancellationToken);
        Assert.Equal(ProfileNames.SecurityGuard, profileName);
    }

    [Theory]
    [InlineData(ProfileNames.Doorman)]
    [InlineData(ProfileNames.SecurityGuard)]
    [InlineData(ProfileNames.TransportationDepartment)]
    public async Task OperationalRolesCannotReactivateWithCredential(string profile)
    {
        var actor = await CreateUserAsync(profile);
        using var client = factory.CreateClient();
        await AuthenticateClientAsync(client, actor.Email);
        var response = await client.PostAsJsonAsync("/users/999/reactivation-with-reset",
            new { reason = "SuspeitaComprometimento" }, TestContext.Current.CancellationToken);
        Assert.Equal(HttpStatusCode.Forbidden, response.StatusCode);
    }

    [Fact]
    public async Task SecureReactivationValidatesReasonAndAccountStateWithoutMutation()
    {
        var administrator = await CreateUserAsync(ProfileNames.Administrator);
        var target = await CreateUserAsync(ProfileNames.Doorman);
        using var client = factory.CreateClient();
        await AuthenticateClientAsync(client, administrator.Email);
        var active = await client.PostAsJsonAsync($"/users/{target.Id}/reactivation-with-reset",
            new { reason = "SuspeitaComprometimento" }, TestContext.Current.CancellationToken);
        await ConflictAssert.HasCodeAsync(active, "account_already_active");
        var self = await client.PostAsJsonAsync($"/users/{administrator.Id}/reactivation-with-reset",
            new { reason = "SuspeitaComprometimento" }, TestContext.Current.CancellationToken);
        await ConflictAssert.HasCodeAsync(self, "account_own_reactivation");
        Assert.Equal(HttpStatusCode.NoContent,
            (await client.DeleteAsync($"/users/{target.Id}", TestContext.Current.CancellationToken)).StatusCode);
        var invalid = await client.PostAsJsonAsync($"/users/{target.Id}/reactivation-with-reset",
            new { reason = "não catalogado" }, TestContext.Current.CancellationToken);
        Assert.Equal(HttpStatusCode.BadRequest, invalid.StatusCode);
        Assert.False(await IsUserActiveAsync(target.Id));
        using var anonymous = factory.CreateClient();
        var unauthenticated = await anonymous.PostAsJsonAsync($"/users/{target.Id}/reactivation-with-reset",
            new { reason = "SuspeitaComprometimento" }, TestContext.Current.CancellationToken);
        Assert.Equal(HttpStatusCode.Unauthorized, unauthenticated.StatusCode);
    }

    [Fact]
    public async Task ConcurrentSecureReactivationsIssueOnlyOneCredential()
    {
        var administrator = await CreateUserAsync(ProfileNames.Administrator);
        var target = await CreateUserAsync(ProfileNames.Doorman);
        using var client = factory.CreateClient();
        await AuthenticateClientAsync(client, administrator.Email);
        Assert.Equal(HttpStatusCode.NoContent,
            (await client.DeleteAsync($"/users/{target.Id}", TestContext.Current.CancellationToken)).StatusCode);
        var responses = await Task.WhenAll(Enumerable.Range(0, 2).Select(_ =>
            client.PostAsJsonAsync($"/users/{target.Id}/reactivation-with-reset",
                new { reason = "SuspeitaComprometimento" }, TestContext.Current.CancellationToken)));
        Assert.Single(responses, response => response.StatusCode == HttpStatusCode.OK);
        await ConflictAssert.HasCodeAsync(
            Assert.Single(responses, response => response.StatusCode == HttpStatusCode.Conflict),
            "account_already_active");
        using var scope = factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<ControleAcessoVeiculosDbContext>();
        Assert.Equal(1, await db.Auditorias.CountAsync(audit => audit.RegistroId == target.Id &&
            audit.Entidade == nameof(Usuario) &&
            audit.Detalhes == "Administrator reactivated a local account with a new temporary credential.",
            TestContext.Current.CancellationToken));
        foreach (var response in responses) response.Dispose();
    }

    [Fact]
    public async Task FailedReactivationAuditRollsBackAccountAndCredential()
    {
        var administrator = await CreateUserAsync(ProfileNames.Administrator);
        var target = await CreateUserAsync(ProfileNames.Doorman);
        using var client = factory.CreateClient();
        await AuthenticateClientAsync(client, administrator.Email);
        Assert.Equal(HttpStatusCode.NoContent,
            (await client.DeleteAsync($"/users/{target.Id}", TestContext.Current.CancellationToken)).StatusCode);
        int previousVersion;
        string? previousHash;
        using (var failureScope = factory.Services.CreateScope())
        {
            var db = failureScope.ServiceProvider.GetRequiredService<ControleAcessoVeiculosDbContext>();
            Assert.False(await db.Usuarios.AnyAsync(u => u.Id == int.MaxValue,
                TestContext.Current.CancellationToken));
            var before = await db.Usuarios.AsNoTracking().SingleAsync(u => u.Id == target.Id,
                TestContext.Current.CancellationToken);
            previousVersion = before.VersaoCredencial;
            previousHash = before.SenhaHash;
            var store = failureScope.ServiceProvider.GetRequiredService<
                ControleAcessoVeiculos.Application.Accounts.IUserAccountReactivationStore>();
            var hasher = failureScope.ServiceProvider.GetRequiredService<IPasswordHashService>();
            var now = DateTime.UtcNow;
            // Missing audit actor intentionally forces a foreign-key failure at SaveChanges.
            await Assert.ThrowsAsync<DbUpdateException>(() => store.TryReactivateWithCredentialAsync(
                target.Id, int.MaxValue, hasher.Hash("Test-only-new-credential-123!"),
                now, now.AddMinutes(30), "SuspeitaComprometimento",
                TestContext.Current.CancellationToken));
        }
        using var verification = factory.Services.CreateScope();
        var context = verification.ServiceProvider.GetRequiredService<ControleAcessoVeiculosDbContext>();
        var after = await context.Usuarios.AsNoTracking().SingleAsync(u => u.Id == target.Id,
            TestContext.Current.CancellationToken);
        Assert.False(after.Ativo);
        Assert.Equal(previousVersion, after.VersaoCredencial);
        Assert.Equal(previousHash, after.SenhaHash);
        Assert.Equal(1, await context.Auditorias.CountAsync(a => a.Entidade == nameof(Usuario) &&
            a.RegistroId == target.Id && a.TipoAcao == TipoAcaoAuditoria.Alteracao,
            TestContext.Current.CancellationToken));
    }

    [Fact]
    public async Task GoogleReactivationPreservesIdentityAndDoesNotCreateLocalPassword()
    {
        var administrator = await CreateUserAsync(ProfileNames.Administrator);
        var target = await CreateUserAsync(ProfileNames.Doorman);
        var subject = $"qa-{Guid.NewGuid():N}";
        using (var setup = factory.Services.CreateScope())
        {
            var db = setup.ServiceProvider.GetRequiredService<ControleAcessoVeiculosDbContext>();
            var user = await db.Usuarios.SingleAsync(u => u.Id == target.Id, TestContext.Current.CancellationToken);
            user.AlterarPerfilEAutenticacao(user.PerfilId, MetodoAutenticacao.Google, DateTime.UtcNow);
            user.VincularIdentidadeGoogle(subject, DateTime.UtcNow);
            user.Desativar(DateTime.UtcNow);
            await db.SaveChangesAsync(TestContext.Current.CancellationToken);
        }
        using var client = factory.CreateClient();
        await AuthenticateClientAsync(client, administrator.Email);
        var invalidReset = await client.PostAsJsonAsync($"/users/{target.Id}/reactivation-with-reset",
            new { reason = "SuspeitaComprometimento" }, TestContext.Current.CancellationToken);
        await ConflictAssert.HasCodeAsync(invalidReset, "account_uses_google");
        Assert.False(await IsUserActiveAsync(target.Id));
        var reactivation = await client.PostAsync($"/users/{target.Id}/reactivation",
            null, TestContext.Current.CancellationToken);
        Assert.Equal(HttpStatusCode.NoContent, reactivation.StatusCode);
        using var verification = factory.Services.CreateScope();
        var context = verification.ServiceProvider.GetRequiredService<ControleAcessoVeiculosDbContext>();
        var restored = await context.Usuarios.AsNoTracking().SingleAsync(u => u.Id == target.Id,
            TestContext.Current.CancellationToken);
        Assert.True(restored.Ativo);
        Assert.Equal(MetodoAutenticacao.Google, restored.MetodoAutenticacao);
        Assert.Equal(subject, restored.GoogleSubject);
        Assert.Null(restored.SenhaHash);
    }

    private async Task<TestUser> CreateUserAsync(string profileName)
    {
        using var scope = factory.Services.CreateScope();
        var dbContext = scope.ServiceProvider.GetRequiredService<ControleAcessoVeiculosDbContext>();
        var passwordHasher = scope.ServiceProvider.GetRequiredService<IPasswordHashService>();
        var suffix = Guid.NewGuid().ToString("N");
        var profile = await dbContext.Perfis.SingleOrDefaultAsync(item => item.Nome == profileName);

        if (profile is null)
        {
            profile = new Perfil(profileName, "Perfil criado exclusivamente para teste de integração.");
            dbContext.Perfis.Add(profile);
        }

        var person = new Pessoa($"Pessoa de Teste {suffix}");
        dbContext.Pessoas.Add(person);
        await dbContext.SaveChangesAsync();

        var email = $"account-{suffix}@example.test";
        var user = new Usuario(email, passwordHasher.Hash(Password), person.Id, profile.Id);
        dbContext.Usuarios.Add(user);
        await dbContext.SaveChangesAsync();
        return new TestUser(user.Id, email);
    }

    private static async Task AuthenticateClientAsync(HttpClient client, string email)
    {
        var login = await client.PostAsJsonAsync("/auth/login", new
        {
            email,
            password = Password
        });
        var body = await login.Content.ReadFromJsonAsync<LoginResponse>();
        login.EnsureSuccessStatusCode();
        Assert.NotNull(body);
        client.DefaultRequestHeaders.Authorization =
            new AuthenticationHeaderValue("Bearer", body.AccessToken);
    }

    private async Task<bool> IsUserActiveAsync(int userId)
    {
        using var scope = factory.Services.CreateScope();
        var dbContext = scope.ServiceProvider.GetRequiredService<ControleAcessoVeiculosDbContext>();
        return await dbContext.Usuarios
            .Where(user => user.Id == userId)
            .Select(user => user.Ativo)
            .SingleAsync();
    }

    private async Task<IReadOnlyList<int>> DeactivateOtherAdministratorsAsync(
        int firstId,
        int secondId)
    {
        using var scope = factory.Services.CreateScope();
        var dbContext = scope.ServiceProvider.GetRequiredService<ControleAcessoVeiculosDbContext>();
        var ids = await dbContext.Usuarios
            .Where(user => user.Ativo && user.Id != firstId && user.Id != secondId)
            .Join(
                dbContext.Perfis.Where(profile => profile.Nome == ProfileNames.Administrator),
                user => user.PerfilId,
                profile => profile.Id,
                (user, _) => user.Id)
            .ToListAsync();

        await dbContext.Usuarios
            .Where(user => ids.Contains(user.Id))
            .ExecuteUpdateAsync(setters => setters.SetProperty(user => user.Ativo, false));
        return ids;
    }

    private async Task<int> CountActiveAdministratorsAsync(int firstId, int secondId)
    {
        using var scope = factory.Services.CreateScope();
        var dbContext = scope.ServiceProvider.GetRequiredService<ControleAcessoVeiculosDbContext>();
        return await dbContext.Usuarios.CountAsync(user =>
            user.Ativo && (user.Id == firstId || user.Id == secondId));
    }

    private async Task ReactivateUsersDirectlyAsync(IEnumerable<int> userIds)
    {
        var ids = userIds.Distinct().ToArray();
        using var scope = factory.Services.CreateScope();
        var dbContext = scope.ServiceProvider.GetRequiredService<ControleAcessoVeiculosDbContext>();
        await dbContext.Usuarios
            .Where(user => ids.Contains(user.Id))
            .ExecuteUpdateAsync(setters => setters.SetProperty(user => user.Ativo, true));
    }

    private async Task InstallRejectingAccountAuditTriggerAsync()
    {
        using var scope = factory.Services.CreateScope();
        var dbContext = scope.ServiceProvider.GetRequiredService<ControleAcessoVeiculosDbContext>();
        await dbContext.Database.ExecuteSqlRawAsync("""
            CREATE OR REPLACE FUNCTION dbo.reject_account_state_audit()
            RETURNS trigger AS $$
            BEGIN
                IF NEW.entidade = 'Usuario' AND NEW.tipo_acao = 'Alteracao' THEN
                    RAISE EXCEPTION 'account state audit rejected for integration test';
                END IF;
                RETURN NEW;
            END;
            $$ LANGUAGE plpgsql;

            CREATE TRIGGER reject_account_state_audit_trigger
            BEFORE INSERT ON dbo.auditorias
            FOR EACH ROW EXECUTE FUNCTION dbo.reject_account_state_audit();
            """);
    }

    private async Task RemoveRejectingAccountAuditTriggerAsync()
    {
        using var scope = factory.Services.CreateScope();
        var dbContext = scope.ServiceProvider.GetRequiredService<ControleAcessoVeiculosDbContext>();
        await dbContext.Database.ExecuteSqlRawAsync("""
            DROP TRIGGER IF EXISTS reject_account_state_audit_trigger ON dbo.auditorias;
            DROP FUNCTION IF EXISTS dbo.reject_account_state_audit();
            """);
    }

    private static readonly JsonSerializerOptions JsonOptions = new(JsonSerializerDefaults.Web);

    private sealed record TestUser(int Id, string Email);
    private sealed record LoginResponse(string AccessToken, DateTime ExpiresAtUtc);
    private sealed record ChangeProfileResponse(
        string PreviousProfileName,
        string CurrentProfileName,
        string AuthenticationMethod,
        string? TemporaryCredential,
        DateTime? TemporaryCredentialExpiresAtUtc);
    private sealed record UserResponse(
        int Id,
        string Email,
        string ProfileName,
        bool Active);
    private sealed record PagedUsersResponse(
        IReadOnlyList<UserResponse> Items,
        int TotalCount);
}
