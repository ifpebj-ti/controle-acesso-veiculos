using ControleAcessoVeiculos.Application.Authentication;
using ControleAcessoVeiculos.Domain.Entities;
using ControleAcessoVeiculos.Domain.Enums;

namespace ControleAcessoVeiculos.Application.Tests;

public sealed class AuthenticatedPasswordChangeServiceTests
{
    private static readonly DateTimeOffset FixedNow =
        new(2026, 9, 21, 12, 0, 0, TimeSpan.Zero);

    [Fact]
    public async Task InvalidInputDoesNotOpenTransaction()
    {
        var store = new FakeStore(CreateUser());
        var service = CreateService(store);

        var result = await service.ChangeAsync(1, 1, string.Empty, "short", TestContext.Current.CancellationToken);

        Assert.Equal(AuthenticatedPasswordChangeStatus.Validation, result.Status);
        Assert.Contains("currentPassword", result.Errors.Keys);
        Assert.Contains("newPassword", result.Errors.Keys);
        Assert.Equal(0, store.TransactionCalls);
    }

    [Fact]
    public async Task WrongCurrentPasswordDoesNotChangeCredentialOrSessions()
    {
        var user = CreateUser();
        var session = CreateSession(1);
        var store = new FakeStore(user, session);
        var service = CreateService(store);

        var result = await service.ChangeAsync(1, 1, "Wrong-password-123!", "New-test-password-456!", TestContext.Current.CancellationToken);

        Assert.Equal(
            AuthenticatedPasswordChangeStatus.InvalidCurrentPassword,
            result.Status);
        Assert.Equal("HASH::Current-test-password-123!", user.SenhaHash);
        Assert.Equal(1, user.VersaoCredencial);
        Assert.False(session.FoiRevogada);
        Assert.Null(store.Audit);
    }

    [Fact]
    public async Task ValidChangeUpdatesCredentialRevokesSessionsAndCreatesMinimalAudit()
    {
        var user = CreateUser();
        var session = CreateSession(1);
        var store = new FakeStore(user, session);
        var service = CreateService(store);

        var result = await service.ChangeAsync(1, 1, "Current-test-password-123!", "New-test-password-456!", TestContext.Current.CancellationToken);

        Assert.Equal(AuthenticatedPasswordChangeStatus.Success, result.Status);
        Assert.Equal("HASH::New-test-password-456!", user.SenhaHash);
        Assert.Equal(2, user.VersaoCredencial);
        Assert.True(session.FoiRevogada);
        Assert.Equal(MotivoRevogacaoSessao.SenhaAlterada, session.MotivoRevogacao);
        Assert.Equal(1, store.Audit?.UserId);
        Assert.Equal(1, store.Audit?.PreviousCredentialVersion);
        Assert.Equal(2, store.Audit?.CurrentCredentialVersion);
        Assert.Equal(FixedNow.UtcDateTime, store.Audit?.OccurredAtUtc);
    }

    [Fact]
    public async Task CurrentPasswordCannotBeReused()
    {
        var user = CreateUser();
        var store = new FakeStore(user);
        var service = CreateService(store);

        var result = await service.ChangeAsync(1, 1, "Current-test-password-123!", "Current-test-password-123!", TestContext.Current.CancellationToken);

        Assert.Equal(AuthenticatedPasswordChangeStatus.Validation, result.Status);
        Assert.Equal(0, store.TransactionCalls);
        Assert.Equal(1, user.VersaoCredencial);
    }

    [Fact]
    public async Task ConfirmationPauseExpiresWithoutExtendingOrBlockingNormalLogin()
    {
        var user = CreateUser();
        var store = new FakeStore(user);
        var clock = new FixedTimeProvider(FixedNow);
        var service = new AuthenticatedPasswordChangeService(store, new FakePasswordHashService(), clock);
        var cancellationToken = TestContext.Current.CancellationToken;

        for (var attempt = 1; attempt <= 5; attempt++)
        {
            var result = await service.ChangeAsync(1, 1, "Wrong-password-123!", "New-test-password-456!", cancellationToken);
            Assert.Equal(
                attempt < 5 ? AuthenticatedPasswordChangeStatus.InvalidCurrentPassword
                    : AuthenticatedPasswordChangeStatus.Throttled,
                result.Status);
        }

        Assert.Equal(FixedNow.UtcDateTime.AddMinutes(5), store.PauseAudits.Single());
        Assert.Null(user.BloqueadoAte);
        Assert.Equal(0, user.TentativasFalhas);
        clock.Now = FixedNow.AddMinutes(4);

        var paused = await service.ChangeAsync(1, 1, "Current-test-password-123!", "New-test-password-456!", cancellationToken);
        Assert.Equal(TimeSpan.FromMinutes(1), paused.RetryAfter);
        Assert.Single(store.PauseAudits);

        clock.Now = FixedNow.AddMinutes(5);
        var changed = await service.ChangeAsync(1, 1, "Current-test-password-123!", "New-test-password-456!", cancellationToken);
        Assert.Equal(AuthenticatedPasswordChangeStatus.Success, changed.Status);
        Assert.Equal(0, user.FalhasConfirmacaoSenha);
        Assert.Null(user.PausaConfirmacaoSenhaAte);
    }

    [Fact]
    public async Task OldFailuresExpireAndAdministrativeResetClearsConfirmationState()
    {
        var user = CreateUser();
        var store = new FakeStore(user);
        var clock = new FixedTimeProvider(FixedNow);
        var service = new AuthenticatedPasswordChangeService(store, new FakePasswordHashService(), clock);

        for (var attempt = 0; attempt < 4; attempt++)
        {
            await service.ChangeAsync(1, 1, "Wrong-password-123!", "New-test-password-456!", TestContext.Current.CancellationToken);
        }

        clock.Now = FixedNow.AddMinutes(15);
        await service.ChangeAsync(1, 1, "Wrong-password-123!", "New-test-password-456!", TestContext.Current.CancellationToken);
        Assert.Equal(1, user.FalhasConfirmacaoSenha);
        Assert.Empty(store.PauseAudits);

        user.DefinirCredencialTemporaria("HASH::Temporary-test-password-123!", clock.Now.UtcDateTime.AddHours(1), clock.Now.UtcDateTime);
        Assert.Equal(0, user.FalhasConfirmacaoSenha);
        Assert.Null(user.PrimeiraFalhaConfirmacaoSenhaEm);
        Assert.Null(user.PausaConfirmacaoSenhaAte);
    }

    [Fact]
    public async Task OlderCredentialVersionDoesNotCountAgainstReplacementCredential()
    {
        var user = CreateUser();
        user.DefinirCredencialTemporaria("HASH::Replacement-test-password!", FixedNow.UtcDateTime.AddHours(1), FixedNow.UtcDateTime);
        var store = new FakeStore(user);
        var service = CreateService(store);

        var result = await service.ChangeAsync(
            1, 1, "Wrong-test-password!", "New-test-password-456!", TestContext.Current.CancellationToken);

        Assert.Equal(AuthenticatedPasswordChangeStatus.Unauthorized, result.Status);
        Assert.Equal(0, user.FalhasConfirmacaoSenha);
        Assert.Null(user.PausaConfirmacaoSenhaAte);
        Assert.Empty(store.PauseAudits);
    }

    private static AuthenticatedPasswordChangeService CreateService(FakeStore store) =>
        new(store, new FakePasswordHashService(), new FixedTimeProvider(FixedNow));

    private static Usuario CreateUser() =>
        new(
            "password-change@example.test",
            "HASH::Current-test-password-123!",
            1,
            1);

    private static SessaoAutenticacao CreateSession(int userId) =>
        new(
            userId,
            Guid.NewGuid(),
            "refresh-token-hash",
            FixedNow.UtcDateTime.AddMinutes(-5),
            FixedNow.UtcDateTime.AddHours(1));

    private sealed class FakeStore(
        Usuario? user,
        params SessaoAutenticacao[] sessions) : IAuthenticatedPasswordChangeStore
    {
        public List<DateTime> PauseAudits { get; } = [];
        public int TransactionCalls { get; private set; }
        public AuthenticatedPasswordChangeAudit? Audit { get; private set; }

        public Task<Usuario?> FindUserForUpdateAsync(
            int userId,
            CancellationToken cancellationToken) =>
            Task.FromResult(userId == 1 ? user : null);

        public Task<IReadOnlyList<SessaoAutenticacao>> FindSessionsForUpdateAsync(
            int userId,
            CancellationToken cancellationToken) =>
            Task.FromResult<IReadOnlyList<SessaoAutenticacao>>(sessions);

        public Task SaveChangesAsync(
            AuthenticatedPasswordChangeAudit audit,
            CancellationToken cancellationToken)
        {
            Audit = audit;
            return Task.CompletedTask;
        }

        public Task SaveConfirmationFailureAsync(
            int userId,
            DateTime occurredAtUtc,
            DateTime? pausedUntilUtc,
            CancellationToken cancellationToken)
        {
            if (pausedUntilUtc is DateTime pause)
            {
                PauseAudits.Add(pause);
            }

            return Task.CompletedTask;
        }

        public async Task<TResult> ExecuteInTransactionAsync<TResult>(
            Func<CancellationToken, Task<TResult>> operation,
            CancellationToken cancellationToken)
        {
            TransactionCalls++;
            return await operation(cancellationToken);
        }
    }

    private sealed class FakePasswordHashService : IPasswordHashService
    {
        public string Hash(string password) => $"HASH::{password}";

        public PasswordHashVerificationResult Verify(
            string passwordHash,
            string password) =>
            passwordHash == Hash(password)
                ? PasswordHashVerificationResult.Success
                : PasswordHashVerificationResult.Failed;

        public void PerformDummyVerification(string password)
        {
        }
    }

    private sealed class FixedTimeProvider(DateTimeOffset now) : TimeProvider
    {
        public DateTimeOffset Now { get; set; } = now;

        public override DateTimeOffset GetUtcNow() => Now;
    }
}
