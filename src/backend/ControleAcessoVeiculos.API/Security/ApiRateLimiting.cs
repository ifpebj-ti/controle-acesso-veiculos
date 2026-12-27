using System.IdentityModel.Tokens.Jwt;
using System.Threading.RateLimiting;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;

namespace ControleAcessoVeiculos.API.Security;

public sealed class ApiRateLimitOptions
{
    public const string SectionName = "RateLimiting";

    public int GlobalPermitLimit { get; set; } = 300;

    public int GlobalWindowSeconds { get; set; } = 60;

    public int LoginPermitLimit { get; set; } = 30;

    public int LoginWindowSeconds { get; set; } = 60;

    /// <summary>Renewals that bring a session cookie, by address.</summary>
    public int SessionRefreshPermitLimit { get; set; } = 120;

    public int SessionRefreshWindowSeconds { get; set; } = 60;

    /// <summary>Renewals without a session cookie, by address.</summary>
    public int AnonymousRefreshPermitLimit { get; set; } = 30;

    public int AnonymousRefreshWindowSeconds { get; set; } = 60;

    public int PasswordChangePermitLimit { get; set; } = 5;

    public int PasswordChangeWindowSeconds { get; set; } = 60;

    public void Validate()
    {
        ValidatePositive(GlobalPermitLimit, nameof(GlobalPermitLimit));
        ValidatePositive(GlobalWindowSeconds, nameof(GlobalWindowSeconds));
        ValidatePositive(LoginPermitLimit, nameof(LoginPermitLimit));
        ValidatePositive(LoginWindowSeconds, nameof(LoginWindowSeconds));
        ValidatePositive(SessionRefreshPermitLimit, nameof(SessionRefreshPermitLimit));
        ValidatePositive(SessionRefreshWindowSeconds, nameof(SessionRefreshWindowSeconds));
        ValidatePositive(AnonymousRefreshPermitLimit, nameof(AnonymousRefreshPermitLimit));
        ValidatePositive(AnonymousRefreshWindowSeconds, nameof(AnonymousRefreshWindowSeconds));
        ValidatePositive(PasswordChangePermitLimit, nameof(PasswordChangePermitLimit));
        ValidatePositive(PasswordChangeWindowSeconds, nameof(PasswordChangeWindowSeconds));
    }

    private static void ValidatePositive(int value, string propertyName)
    {
        if (value <= 0)
        {
            throw new InvalidOperationException(
                $"{SectionName}:{propertyName} deve ser maior que zero.");
        }
    }
}

public static class ApiRateLimiting
{
    public const string LoginPolicy = "LoginRateLimit";
    public const string SessionRefreshPolicy = "SessionRefreshRateLimit";
    public const string PasswordChangePolicy = "PasswordChangeRateLimit";

    public static void Configure(
        RateLimiterOptions options,
        ApiRateLimitOptions limits)
    {
        options.RejectionStatusCode = StatusCodes.Status429TooManyRequests;
        options.GlobalLimiter = PartitionedRateLimiter.Create<HttpContext, string>(
            // Renewals have their own quota for each address. Counting them here too would
            // let anonymous renewals spend the quota that login shares with that address.
            context => IsSessionRefresh(context)
                ? RateLimitPartition.GetNoLimiter("session-refresh")
                : CreateFixedWindowPartition(
                    $"global:{ResolveClientKey(context)}",
                    limits.GlobalPermitLimit,
                    limits.GlobalWindowSeconds));
        options.AddPolicy(
            LoginPolicy,
            context => CreateFixedWindowPartition(
                $"login:{ResolveConnectionAddress(context)}",
                limits.LoginPermitLimit,
                limits.LoginWindowSeconds));
        options.AddPolicy(
            SessionRefreshPolicy,
            // The cookie only chooses between two quotas. Its value never becomes a key,
            // because each invented value would open another quota and use more memory.
            context => HasSessionCookie(context)
                ? CreateFixedWindowPartition(
                    $"session-refresh:{ResolveConnectionAddress(context)}",
                    limits.SessionRefreshPermitLimit,
                    limits.SessionRefreshWindowSeconds)
                : CreateFixedWindowPartition(
                    $"anonymous-refresh:{ResolveConnectionAddress(context)}",
                    limits.AnonymousRefreshPermitLimit,
                    limits.AnonymousRefreshWindowSeconds));
        options.AddPolicy(
            PasswordChangePolicy,
            context => CreateFixedWindowPartition(
                $"password-change:{ResolveClientKey(context)}",
                limits.PasswordChangePermitLimit,
                limits.PasswordChangeWindowSeconds));
        options.OnRejected = WriteRejectedResponseAsync;
    }

    private static RateLimitPartition<string> CreateFixedWindowPartition(
        string partitionKey,
        int permitLimit,
        int windowSeconds) =>
        RateLimitPartition.GetFixedWindowLimiter(
            partitionKey,
            _ => new FixedWindowRateLimiterOptions
            {
                PermitLimit = permitLimit,
                Window = TimeSpan.FromSeconds(windowSeconds),
                QueueLimit = 0,
                QueueProcessingOrder = QueueProcessingOrder.OldestFirst,
                AutoReplenishment = true
            });

    private static bool IsSessionRefresh(HttpContext context) =>
        context.GetEndpoint()?.Metadata.GetMetadata<EnableRateLimitingAttribute>()?.PolicyName ==
            SessionRefreshPolicy;

    private static bool HasSessionCookie(HttpContext context) =>
        context.RequestServices.GetRequiredService<AuthenticationSessionCookie>()
            .TryRead(context.Request, out var value) && !string.IsNullOrWhiteSpace(value);

    private static string ResolveClientKey(HttpContext context)
    {
        var subject = context.User.FindFirst(JwtRegisteredClaimNames.Sub)?.Value;

        return string.IsNullOrWhiteSpace(subject)
            ? $"ip:{ResolveConnectionAddress(context)}"
            : $"user:{subject}";
    }

    private static string ResolveConnectionAddress(HttpContext context) =>
        context.Connection.RemoteIpAddress?.ToString() ?? "unknown";

    private static async ValueTask WriteRejectedResponseAsync(
        OnRejectedContext context,
        CancellationToken cancellationToken)
    {
        if (context.Lease.TryGetMetadata(MetadataName.RetryAfter, out var retryAfter))
        {
            context.HttpContext.Response.Headers.RetryAfter =
                Math.Max(1, (int)Math.Ceiling(retryAfter.TotalSeconds)).ToString();
        }

        var problemDetailsService = context.HttpContext.RequestServices
            .GetRequiredService<IProblemDetailsService>();

        await problemDetailsService.WriteAsync(new ProblemDetailsContext
        {
            HttpContext = context.HttpContext,
            ProblemDetails = new ProblemDetails
            {
                Status = StatusCodes.Status429TooManyRequests,
                Title = "Limite de requisições excedido.",
                Detail = "Aguarde antes de tentar novamente."
            }
        });
    }
}
