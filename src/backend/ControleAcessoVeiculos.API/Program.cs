using ControleAcessoVeiculos.Application.Contingency;
using ControleAcessoVeiculos.Infrastructure.Contingency;
using ControleAcessoVeiculos.Application.CampusDrivers;
using ControleAcessoVeiculos.Infrastructure.CampusDrivers;
using ControleAcessoVeiculos.API.Health;
using ControleAcessoVeiculos.API.Endpoints;
using ControleAcessoVeiculos.API.Middleware;
using ControleAcessoVeiculos.API.Observability;
using ControleAcessoVeiculos.API.OpenApi;
using ControleAcessoVeiculos.API.Reports;
using ControleAcessoVeiculos.API.Security;
using ControleAcessoVeiculos.Application.AccessRecords;
using ControleAcessoVeiculos.Application.Accounts;
using ControleAcessoVeiculos.Application.Authentication;
using ControleAcessoVeiculos.Application.Authorization;
using ControleAcessoVeiculos.Application.Auditing;
using ControleAcessoVeiculos.Application.InstitutionalVehicleUsages;
using ControleAcessoVeiculos.Application.InstitutionalVehicles;
using ControleAcessoVeiculos.Application.InstitutionalDrivers;
using ControleAcessoVeiculos.Application.VehicleTypes;
using ControleAcessoVeiculos.Application.EventAuthorizations;
using ControleAcessoVeiculos.Application.OperationalSummaries;
using ControleAcessoVeiculos.Application.AdministrativeReports;
using ControleAcessoVeiculos.Infrastructure.Authentication;
using ControleAcessoVeiculos.Infrastructure.Auditing;
using ControleAcessoVeiculos.Infrastructure.AccessRecords;
using ControleAcessoVeiculos.Infrastructure.Data;
using ControleAcessoVeiculos.Infrastructure.InstitutionalVehicleUsages;
using ControleAcessoVeiculos.Infrastructure.InstitutionalVehicles;
using ControleAcessoVeiculos.Infrastructure.InstitutionalDrivers;
using ControleAcessoVeiculos.Infrastructure.VehicleTypes;
using ControleAcessoVeiculos.Infrastructure.EventAuthorizations;
using ControleAcessoVeiculos.Infrastructure.OperationalSummaries;
using ControleAcessoVeiculos.Infrastructure.AdministrativeReports;
using System.Globalization;
using System.Net.Mail;
using System.Security.Claims;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Authentication.Cookies;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.AspNetCore.Authentication.OpenIdConnect;
using Microsoft.AspNetCore.WebUtilities;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Diagnostics.HealthChecks;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Diagnostics.HealthChecks;
using Microsoft.IdentityModel.Tokens;
using Microsoft.IdentityModel.Protocols.OpenIdConnect;
using System.Text;
using System.Text.Json;
using System.Text.Json.Serialization;
using QuestPDF.Infrastructure;
using Microsoft.OpenApi;

var builder = WebApplication.CreateBuilder(args);
builder.Configuration.AddRuntimeSecretFiles();

var googleOidcOptions = builder.Configuration
    .GetSection(GoogleOidcOptions.SectionName)
    .Get<GoogleOidcOptions>() ?? new GoogleOidcOptions();
googleOidcOptions.Validate();
var googleAvatarEnabled = googleOidcOptions.Enabled && googleOidcOptions.AvatarEnabled;

QuestPDF.Settings.License = LicenseType.Community;

// Add services to the container.
// Learn more about configuring OpenAPI at https://aka.ms/aspnet/openapi
builder.Services.AddOpenApi(options =>
{
    options.AddDocumentTransformer<BearerSecuritySchemeTransformer>();
    options.AddOperationTransformer<BearerSecurityRequirementTransformer>();
    options.AddSchemaTransformer((schema, context, _) =>
    {
        if (context.JsonTypeInfo.Type == typeof(LoginUserResponse))
        {
            schema.Required?.Remove("avatarUrl");
            if (!googleAvatarEnabled)
            {
                schema.Properties?.Remove("avatarUrl");
            }
            else if (schema.Properties is { } properties && properties.ContainsKey("avatarUrl"))
            {
                properties["avatarUrl"] = new OpenApiSchema
                {
                    Type = JsonSchemaType.String | JsonSchemaType.Null
                };
            }
        }

        return Task.CompletedTask;
    });
});
builder.Services.AddConfiguredDataProtection(builder.Configuration, builder.Environment);
builder.Services.AddApiObservability(builder.Configuration);
builder.Services.AddProblemDetails(options =>
{
    options.CustomizeProblemDetails = context =>
    {
        var correlationId = RequestSafetyMiddleware.GetCorrelationId(context.HttpContext);
        context.ProblemDetails.Extensions["correlationId"] = correlationId;
        // Preserve the legacy field without exposing infrastructure trace identifiers.
        context.ProblemDetails.Extensions["traceId"] = correlationId;
    };
});
builder.Services.AddAntiforgery(options =>
{
    options.HeaderName = "X-CSRF-TOKEN";
    options.Cookie.Name = "cav_csrf";
    options.Cookie.HttpOnly = false;
    options.Cookie.IsEssential = true;
    options.Cookie.SameSite = SameSiteMode.Strict;
    options.Cookie.Path = "/auth";
    options.Cookie.SecurePolicy = builder.Environment.IsDevelopment() ||
        builder.Environment.IsEnvironment("LocalContainer") ||
        builder.Environment.IsEnvironment("Testing")
        ? CookieSecurePolicy.None
        : CookieSecurePolicy.Always;
});
builder.WebHost.ConfigureKestrel(options =>
    options.Limits.MaxRequestBodySize = RequestSafetyMiddleware.MaximumRequestBodySize);

var rateLimitOptions = builder.Configuration
    .GetSection(ApiRateLimitOptions.SectionName)
    .Get<ApiRateLimitOptions>() ?? new ApiRateLimitOptions();
rateLimitOptions.Validate();
builder.Services.Configure<ApiRateLimitOptions>(
    builder.Configuration.GetSection(ApiRateLimitOptions.SectionName));
builder.Services.AddRateLimiter(options =>
    ApiRateLimiting.Configure(options, rateLimitOptions));

var jwtOptions = builder.Configuration
    .GetSection(JwtOptions.SectionName)
    .Get<JwtOptions>() ?? new JwtOptions();
jwtOptions.Validate();
builder.Services.Configure<JwtOptions>(
    builder.Configuration.GetSection(JwtOptions.SectionName));

var sessionOptions = builder.Configuration
    .GetSection(AuthenticationSessionOptions.SectionName)
    .Get<AuthenticationSessionOptions>() ?? new AuthenticationSessionOptions();
var sessionPolicy = sessionOptions.Validate();
builder.Services.Configure<AuthenticationSessionOptions>(
    builder.Configuration.GetSection(AuthenticationSessionOptions.SectionName));
builder.Services.AddSingleton(sessionPolicy);

builder.Services.AddSingleton(services => new GoogleAvatarService(
    new HttpClient(new SocketsHttpHandler
    {
        AllowAutoRedirect = false,
        UseCookies = false,
        UseProxy = false,
        ActivityHeadersPropagator = null,
        PooledConnectionLifetime = TimeSpan.FromMinutes(5)
    }),
    services.GetRequiredService<TimeProvider>()));
builder.Services.Configure<GoogleOidcOptions>(
    builder.Configuration.GetSection(GoogleOidcOptions.SectionName));
var homologationTestAccess = builder.Configuration
    .GetSection(HomologationTestAccessOptions.SectionName)
    .Get<HomologationTestAccessOptions>() ?? new HomologationTestAccessOptions();
var homologationPasswordPolicy = homologationTestAccess.Validate(
    builder.Environment.EnvironmentName, DateTimeOffset.UtcNow);
builder.Services.AddSingleton(
    new AuthenticationMethodPolicy(googleOidcOptions.Enabled, homologationPasswordPolicy));

var temporaryCredentialOptions = builder.Configuration
    .GetSection(TemporaryCredentialOptions.SectionName)
    .Get<TemporaryCredentialOptions>() ?? new TemporaryCredentialOptions();
var temporaryCredentialPolicy = temporaryCredentialOptions.Validate();
builder.Services.Configure<TemporaryCredentialOptions>(
    builder.Configuration.GetSection(TemporaryCredentialOptions.SectionName));
builder.Services.AddSingleton(temporaryCredentialPolicy);

var institutionalTimeZoneId =
    builder.Configuration["Institution:TimeZoneId"] ?? "America/Recife";
TimeZoneInfo institutionalTimeZone;
try
{
    institutionalTimeZone = TimeZoneInfo.FindSystemTimeZoneById(institutionalTimeZoneId);
}
catch (TimeZoneNotFoundException exception)
{
    throw new InvalidOperationException(
        $"O fuso institucional '{institutionalTimeZoneId}' não foi encontrado.",
        exception);
}
catch (InvalidTimeZoneException exception)
{
    throw new InvalidOperationException(
        $"O fuso institucional '{institutionalTimeZoneId}' é inválido.",
        exception);
}

var authenticationBuilder = builder.Services
    .AddAuthentication(JwtBearerDefaults.AuthenticationScheme)
    .AddJwtBearer(options =>
    {
        options.MapInboundClaims = false;
        options.TokenValidationParameters = new TokenValidationParameters
        {
            ValidateIssuer = true,
            ValidIssuer = jwtOptions.Issuer,
            ValidateAudience = true,
            ValidAudience = jwtOptions.Audience,
            ValidateIssuerSigningKey = true,
            IssuerSigningKey = new SymmetricSecurityKey(
                Encoding.UTF8.GetBytes(jwtOptions.SigningKey)),
            ValidateLifetime = true,
            ClockSkew = TimeSpan.FromSeconds(30),
            NameClaimType = "email",
            RoleClaimType = System.Security.Claims.ClaimTypes.Role
        };
        options.Events = new JwtBearerEvents
        {
            OnTokenValidated = async context =>
            {
                if (context.Principal is null ||
                    !AuthenticatedUser.TryGetId(context.Principal, out var userId))
                {
                    context.Fail("Invalid token subject.");
                    return;
                }

                if (!AuthenticatedUser.TryGetCredentialVersion(context.Principal, out var credentialVersion))
                {
                    context.Fail("Invalid credential version.");
                    return;
                }

                if (!Guid.TryParseExact(
                        context.Principal.FindFirst(AuthenticationClaimTypes.SessionFamilyId)?.Value,
                        "D", out var sessionFamilyId) || sessionFamilyId == Guid.Empty)
                {
                    context.Fail("Invalid session family.");
                    return;
                }

                var userStore = context.HttpContext.RequestServices
                    .GetRequiredService<IAuthenticationUserStore>();
                if (!await userStore.IsAuthenticationStateValidAsync(
                        userId,
                        credentialVersion,
                        sessionFamilyId,
                        context.HttpContext.RequestAborted))
                {
                    context.Fail("Inactive user account.");
                }
            }
        };
    });

if (googleOidcOptions.Enabled)
{
    authenticationBuilder
        .AddCookie(GoogleOidcOptions.ExternalCookieScheme, options =>
        {
            options.Cookie.Name = "cav_google_external";
            options.Cookie.HttpOnly = true;
            options.Cookie.IsEssential = true;
            options.Cookie.SameSite = SameSiteMode.Lax;
            options.Cookie.SecurePolicy = builder.Environment.IsDevelopment() ||
                builder.Environment.IsEnvironment("LocalContainer") ||
                builder.Environment.IsEnvironment("Testing")
                ? CookieSecurePolicy.SameAsRequest
                : CookieSecurePolicy.Always;
            options.ExpireTimeSpan = TimeSpan.FromMinutes(5);
            options.SlidingExpiration = false;
        })
        .AddOpenIdConnect(GoogleOidcOptions.Scheme, options =>
        {
            options.Authority = "https://accounts.google.com";
            options.ClientId = googleOidcOptions.ClientId;
            options.ClientSecret = googleOidcOptions.ClientSecret;
            // Shared workstations must offer identity choice on each explicit login.
            options.Prompt = OpenIdConnectPrompt.SelectAccount;
            options.CallbackPath = googleOidcOptions.CallbackPath;
            options.ResponseType = OpenIdConnectResponseType.Code;
            options.UsePkce = true;
            options.SaveTokens = false;
            options.MapInboundClaims = false;
            options.SignInScheme = GoogleOidcOptions.ExternalCookieScheme;
            options.Scope.Clear();
            options.Scope.Add("openid");
            options.Scope.Add("email");
            options.Scope.Add("profile");
            options.TokenValidationParameters.NameClaimType = "email";
            options.Events = new OpenIdConnectEvents
            {
                OnTokenValidated = context =>
                {
                    var subject = context.Principal?.FindFirstValue("sub");
                    var email = context.Principal?.FindFirstValue("email");
                    var emailVerified = string.Equals(
                        context.Principal?.FindFirstValue("email_verified"),
                        bool.TrueString,
                        StringComparison.OrdinalIgnoreCase);

                    if (string.IsNullOrWhiteSpace(subject) ||
                        string.IsNullOrWhiteSpace(email) ||
                        !emailVerified)
                    {
                        context.Fail("The Google identity is incomplete or unverified.");
                    }

                    return Task.CompletedTask;
                },
                OnAccessDenied = async context =>
                {
                    // The OIDC handler validates protected state and correlation
                    // before raising this event. Invalid callbacks still fail closed.
                    context.HandleResponse();
                    context.Response.Headers.CacheControl = "no-store";
                    await context.HttpContext.SignOutAsync(GoogleOidcOptions.ExternalCookieScheme);
                    context.Response.Redirect(QueryHelpers.AddQueryString(
                        googleOidcOptions.FrontendCompletionPath,
                        "status",
                        "denied"));
                },
                OnRemoteFailure = async context =>
                {
                    context.HandleResponse();
                    context.Response.StatusCode = StatusCodes.Status401Unauthorized;
                    context.Response.Headers.CacheControl = "no-store";
                    await context.Response.WriteAsJsonAsync(new
                    {
                        Message = "Não foi possível concluir a autenticação pelo Google."
                    });
                }
            };
        });
}

builder.Services.AddAuthorizationBuilder()
    .SetFallbackPolicy(new AuthorizationPolicyBuilder()
        .RequireAuthenticatedUser()
        .Build())
    .AddPolicy(AuthorizationPolicies.OperateAccess, policy => policy.RequireRole(
        ProfileNames.Doorman,
        ProfileNames.SecurityGuard,
        ProfileNames.TransportationDepartment,
        ProfileNames.Administrator))
    .AddPolicy(AuthorizationPolicies.RegisterGeneralAccessEntry, policy => policy.RequireRole(
        ProfileNames.Doorman,
        ProfileNames.SecurityGuard,
        ProfileNames.Administrator))
    .AddPolicy(AuthorizationPolicies.ReviewAccessRecords, policy => policy.RequireRole(
        ProfileNames.Doorman,
        ProfileNames.SecurityGuard,
        ProfileNames.TransportationDepartment,
        ProfileNames.Administrator))
    .AddPolicy(AuthorizationPolicies.CorrectAccessRecords, policy => policy.RequireRole(
        ProfileNames.Doorman,
        ProfileNames.SecurityGuard,
        ProfileNames.TransportationDepartment,
        ProfileNames.Administrator))
    .AddPolicy(AuthorizationPolicies.ReviewAccessCorrections, policy => policy.RequireRole(
        ProfileNames.TransportationDepartment,
        ProfileNames.Administrator))
    .AddPolicy(AuthorizationPolicies.ExceptionallyCloseAccessRecords,
        policy => policy.RequireRole(
            ProfileNames.Doorman,
            ProfileNames.SecurityGuard,
            ProfileNames.TransportationDepartment,
            ProfileNames.Administrator))
    .AddPolicy(AuthorizationPolicies.ReviewTransportationRecords, policy => policy.RequireRole(
        ProfileNames.TransportationDepartment,
        ProfileNames.Administrator))
    .AddPolicy(AuthorizationPolicies.ReadInstitutionalVehicleCatalog, policy => policy.RequireRole(
        ProfileNames.Doorman,
        ProfileNames.SecurityGuard,
        ProfileNames.TransportationDepartment,
        ProfileNames.Administrator))
    .AddPolicy(AuthorizationPolicies.ManageInstitutionalVehicleCatalog, policy => policy.RequireRole(
        ProfileNames.TransportationDepartment,
        ProfileNames.Administrator))
    .AddPolicy(AuthorizationPolicies.CorrectVehicleTypes, policy => policy.RequireRole(
        ProfileNames.TransportationDepartment,
        ProfileNames.Administrator))
    .AddPolicy(AuthorizationPolicies.ReadInstitutionalDrivers, policy => policy.RequireRole(
        ProfileNames.Doorman,
        ProfileNames.SecurityGuard,
        ProfileNames.TransportationDepartment,
        ProfileNames.Administrator))
    .AddPolicy(AuthorizationPolicies.ManageInstitutionalDrivers, policy => policy.RequireRole(
        ProfileNames.TransportationDepartment,
        ProfileNames.Administrator))
    .AddPolicy(AuthorizationPolicies.ReadEventAuthorizations, policy => policy.RequireRole(
        ProfileNames.Doorman,
        ProfileNames.SecurityGuard,
        ProfileNames.TransportationDepartment,
        ProfileNames.Administrator))
    .AddPolicy(AuthorizationPolicies.ManageEventAuthorizations, policy => policy.RequireRole(
        ProfileNames.TransportationDepartment,
        ProfileNames.Administrator))
    .AddPolicy(AuthorizationPolicies.ManagePaperReconciliation, policy => policy.RequireRole(
        ProfileNames.TransportationDepartment, ProfileNames.Administrator))
    .AddPolicy(AuthorizationPolicies.ManageCampusDrivers, policy => policy.RequireRole(
        ProfileNames.TransportationDepartment, ProfileNames.Administrator))
    .AddPolicy(AuthorizationPolicies.ManageUsers, policy => policy.RequireRole(
        ProfileNames.Administrator))
    .AddPolicy(AuthorizationPolicies.ReviewAuditTrail, policy => policy.RequireRole(
        ProfileNames.TransportationDepartment,
        ProfileNames.Administrator))
    .AddPolicy(AuthorizationPolicies.ReviewOperationalSummary, policy => policy.RequireRole(
        ProfileNames.Doorman,
        ProfileNames.SecurityGuard,
        ProfileNames.TransportationDepartment,
        ProfileNames.Administrator))
    .AddPolicy(AuthorizationPolicies.ReviewAdministrativeReports,
        policy => policy.RequireRole(ProfileNames.TransportationDepartment,
        ProfileNames.Administrator));

builder.Services.AddSingleton(TimeProvider.System);
builder.Services.AddSingleton(institutionalTimeZone);
builder.Services.AddSingleton<IPasswordHashService, AspNetPasswordHashService>();
builder.Services.AddScoped<IAuthenticationUserStore, AuthenticationUserStore>();
builder.Services.AddScoped<IAuthenticationSessionStore, AuthenticationSessionStore>();
builder.Services.AddScoped<IAuthenticatedPasswordChangeStore, AuthenticatedPasswordChangeStore>();
builder.Services.AddScoped<IUserAccountStore, UserAccountStore>();
builder.Services.AddScoped<IUserAccountReactivationStore, UserAccountStore>();
builder.Services.AddScoped<UserAccountReactivationService>();
builder.Services.AddScoped<IAccountProfileStore, UserAccountStore>();
builder.Services.AddScoped<VehicleAccessStore>();
builder.Services.AddScoped<IVehicleAccessStore>(sp => sp.GetRequiredService<VehicleAccessStore>());
builder.Services.AddScoped<PaperReconciliationStore>();
builder.Services.AddScoped<IPaperReconciliationStore>(sp => sp.GetRequiredService<PaperReconciliationStore>());
builder.Services.AddScoped<IPaperReconciliationCatalog>(sp => sp.GetRequiredService<PaperReconciliationStore>());
builder.Services.AddScoped<PaperReconciliationService>();
builder.Services.AddScoped<PaperIncidentService>();
builder.Services.AddScoped<IAccessCorrectionReviewStore, AccessCorrectionReviewStore>();
builder.Services.AddScoped<AccessCorrectionReviewService>();
builder.Services.AddOptions<AccessCorrectionReviewOptions>()
    .Bind(builder.Configuration.GetSection(AccessCorrectionReviewOptions.SectionName))
    .Validate(options => options.RequireApproval || builder.Environment.IsDevelopment() ||
        builder.Environment.IsEnvironment("Testing"),
        "A revisão de correções não pode ser desabilitada fora de Development/Testing.")
    .ValidateOnStart();
builder.Services.AddScoped<IInstitutionalVehicleUsageStore, InstitutionalVehicleUsageStore>();
builder.Services.AddScoped<IInstitutionalVehicleCatalogStore, InstitutionalVehicleCatalogStore>();
builder.Services.AddScoped<IInstitutionalDriverStore, InstitutionalDriverStore>();
builder.Services.AddScoped<IVehicleTypeCorrectionStore, VehicleTypeCorrectionStore>();
builder.Services.AddScoped<IEventAuthorizationStore, EventAuthorizationStore>();
builder.Services.AddScoped<IAuditTrailStore, AuditTrailStore>();
builder.Services.AddScoped<IOperationalSummaryStore, OperationalSummaryStore>();
builder.Services.AddScoped<IAdministrativeReportStore, AdministrativeReportStore>();
builder.Services.AddScoped<IAdministrativeReportExportSecurity,
    AdministrativeReportExportSecurity>();
builder.Services.AddSingleton<IAdministrativeReportPdfRenderer,
    AdministrativeReportPdfRenderer>();
builder.Services.AddScoped<IAccessTokenService, JwtAccessTokenService>();
builder.Services.AddSingleton<IRefreshTokenService, CryptographicRefreshTokenService>();
builder.Services.AddSingleton<ITemporaryCredentialGenerator,
    CryptographicTemporaryCredentialGenerator>();
builder.Services.AddScoped<AuthenticationSessionCookie>();
builder.Services.AddScoped<LoginService>();
builder.Services.AddScoped<GoogleAuthenticationService>();
builder.Services.AddScoped<AuthenticationSessionService>();
builder.Services.AddScoped<AuthenticatedPasswordChangeService>();
builder.Services.AddScoped<CreateUserAccountService>();
builder.Services.AddScoped<AdministrativeCredentialResetService>();
builder.Services.AddScoped<UserAccountLifecycleService>();
builder.Services.AddScoped<ChangeAccountProfileService>();
builder.Services.AddScoped<BootstrapAdministratorService>();
builder.Services.AddScoped<VehicleAccessService>();
builder.Services.AddScoped<CampusDriverService>();
builder.Services.AddScoped<ICampusDriverStore, CampusDriverStore>();
builder.Services.AddScoped<InstitutionalVehicleUsageService>();
builder.Services.AddScoped<IMileageCorrectionStore, MileageCorrectionStore>();
builder.Services.AddScoped<MileageCorrectionService>();
builder.Services.AddScoped<InstitutionalVehicleCatalogService>();
builder.Services.AddScoped<InstitutionalDriverService>();
builder.Services.AddScoped<VehicleTypeCorrectionService>();
builder.Services.AddScoped<EventAuthorizationService>();
builder.Services.AddScoped<AuditTrailService>();
builder.Services.AddScoped<OperationalSummaryService>();
builder.Services.AddScoped<AdministrativeReportService>();

var connectionString = builder.Configuration.GetConnectionString("DefaultConnection")
    ?? Environment.GetEnvironmentVariable("ConnectionStrings__DefaultConnection")
    ?? throw new InvalidOperationException(
        "A connection string 'ConnectionStrings:DefaultConnection' não foi configurada.");

builder.Services.AddDbContext<ControleAcessoVeiculosDbContext>(options =>
    options.UseNpgsql(connectionString));

builder.Services.AddHealthChecks()
    .AddCheck<DatabaseReadinessHealthCheck>(
        "postgresql",
        failureStatus: HealthStatus.Unhealthy,
        tags: ["ready"]);

var app = builder.Build();

// Configure the HTTP request pipeline.
if (app.Environment.IsDevelopment())
{
    app.MapOpenApi().AllowAnonymous();
    app.UseSwaggerUI(options =>
    {
        options.SwaggerEndpoint(
            "/openapi/v1.json",
            "Controle de Acesso de Veículos API v1");
        options.DocumentTitle = "Controle de Acesso de Veículos — API";
        options.DisplayRequestDuration();
        options.EnableDeepLinking();
        options.EnableFilter();
    });
}

app.UseMiddleware<SensitiveResponseHeadersMiddleware>();
app.UseMiddleware<RequestSafetyMiddleware>();
app.UseStatusCodePages();
app.UseHttpsRedirection();
app.UseAuthentication();
app.UseRateLimiter();
app.Use(async (context, next) =>
{
    var requiresPasswordChange = string.Equals(
        context.User.FindFirst(AuthenticationClaimTypes.RequiresPasswordChange)?.Value,
        bool.TrueString,
        StringComparison.OrdinalIgnoreCase);
    var allowedDuringPasswordChange =
        context.Request.Path.Equals("/auth/password", StringComparison.OrdinalIgnoreCase) ||
        context.Request.Path.Equals("/auth/logout", StringComparison.OrdinalIgnoreCase) ||
        context.Request.Path.Equals("/auth/refresh", StringComparison.OrdinalIgnoreCase) ||
        context.Request.Path.Equals("/auth/csrf", StringComparison.OrdinalIgnoreCase);

    if (context.User.Identity?.IsAuthenticated == true &&
        requiresPasswordChange &&
        !allowedDuringPasswordChange)
    {
        context.Response.StatusCode = StatusCodes.Status403Forbidden;
        await context.Response.WriteAsJsonAsync(new
        {
            Type = "https://httpstatuses.com/403",
            Title = "Troca de senha obrigatória.",
            Status = StatusCodes.Status403Forbidden,
            Detail = "Defina uma nova senha antes de acessar as operações do sistema."
        });
        return;
    }

    await next();
});
app.UseAuthorization();
app.UseAntiforgery();

var livenessOptions = new HealthCheckOptions
{
    Predicate = _ => false,
    ResponseWriter = WriteHealthResponse
};

app.MapHealthChecks("/health", livenessOptions)
    .AllowAnonymous()
    .DisableRateLimiting();
app.MapHealthChecks("/health/live", livenessOptions)
    .AllowAnonymous()
    .DisableRateLimiting();
app.MapHealthChecks("/health/ready", new HealthCheckOptions
{
    Predicate = registration => registration.Tags.Contains("ready"),
    ResponseWriter = WriteHealthResponse
})
    .AllowAnonymous()
    .DisableRateLimiting();

app.MapVehicleAccessEndpoints();
app.MapPaperReconciliationEndpoints();
app.MapAccessCorrectionReviewEndpoints();
app.MapMileageCorrectionEndpoints();
app.MapCampusDriverEndpoints();
app.MapInstitutionalVehicleUsageEndpoints();
app.MapInstitutionalVehicleCatalogEndpoints();
app.MapInstitutionalDriverEndpoints();
app.MapVehicleTypeEndpoints();
app.MapEventAuthorizationEndpoints();
app.MapUserAccountEndpoints();
app.MapAuditTrailEndpoints();
app.MapOperationalSummaryEndpoints();
app.MapAdministrativeReportEndpoints();

app.MapGet("/auth/providers", (HttpContext httpContext) =>
{
    SetAuthenticationResponseHeaders(httpContext.Response);
    return Results.Ok(new AuthenticationProvidersResponse(
        GoogleEnabled: googleOidcOptions.Enabled));
})
.AllowAnonymous()
.WithTags("Authentication")
.WithName("GetAuthenticationProviders")
.WithSummary("Informa os provedores de autenticação habilitados")
.Produces<AuthenticationProvidersResponse>(StatusCodes.Status200OK);

app.MapGet("/auth/google/start", (HttpContext httpContext) =>
{
    SetAuthenticationResponseHeaders(httpContext.Response);
    if (!googleOidcOptions.Enabled)
    {
        return Results.NotFound(new
        {
            Message = "A autenticação pelo Google não está habilitada."
        });
    }

    var properties = new AuthenticationProperties
    {
        RedirectUri = "/auth/google/complete"
    };
    return Results.Challenge(properties, [GoogleOidcOptions.Scheme]);
})
.AllowAnonymous()
.RequireRateLimiting(ApiRateLimiting.LoginPolicy)
.WithTags("Authentication")
.WithName("StartGoogleAuthentication")
.WithSummary("Inicia a autenticação Google de uma conta previamente autorizada")
.Produces(StatusCodes.Status302Found)
.Produces(StatusCodes.Status404NotFound)
.Produces(StatusCodes.Status429TooManyRequests);

app.MapGet("/auth/google/complete", async (
    GoogleAuthenticationService googleAuthenticationService,
    GoogleAvatarService googleAvatar,
    AuthenticationSessionCookie sessionCookie,
    HttpContext httpContext,
    CancellationToken cancellationToken) =>
{
    SetAuthenticationResponseHeaders(httpContext.Response);
    if (!googleOidcOptions.Enabled)
    {
        return Results.NotFound();
    }

    var externalAuthentication = await httpContext.AuthenticateAsync(
        GoogleOidcOptions.ExternalCookieScheme);
    if (!externalAuthentication.Succeeded || externalAuthentication.Principal is null)
    {
        await httpContext.SignOutAsync(GoogleOidcOptions.ExternalCookieScheme);
        return Results.Redirect(
            $"{googleOidcOptions.FrontendCompletionPath}?status=denied");
    }

    try
    {
        var principal = externalAuthentication.Principal;
        var subject = principal.FindFirstValue("sub");
        var email = principal.FindFirstValue("email");
        var emailVerified = string.Equals(
            principal.FindFirstValue("email_verified"),
            bool.TrueString,
            StringComparison.OrdinalIgnoreCase);
        var result = await googleAuthenticationService.AuthenticateAsync(
            subject,
            email,
            emailVerified,
            cancellationToken);

        if (!result.IsSuccess)
        {
            return Results.Redirect(
                $"{googleOidcOptions.FrontendCompletionPath}?status=denied");
        }

        sessionCookie.Append(
            httpContext.Response,
            result.RefreshToken!,
            result.SessionExpiresAtUtc!.Value);
        SetSessionDeadlineResponseHeaders(
            httpContext.Response,
            result.SessionObservedAtUtc!.Value,
            result.SessionInactivityExpiresAtUtc!.Value,
            result.SessionExpiresAtUtc.Value);
        if (googleAvatarEnabled && result.User!.SessionFamilyId is { } familyId)
        {
            googleAvatar.Remember(
                result.User.Id,
                familyId,
                principal.FindFirstValue("picture"),
                result.SessionExpiresAtUtc.Value);
        }

        return Results.Redirect(
            $"{googleOidcOptions.FrontendCompletionPath}?status=success");
    }
    finally
    {
        await httpContext.SignOutAsync(GoogleOidcOptions.ExternalCookieScheme);
    }
})
.AllowAnonymous()
.RequireRateLimiting(ApiRateLimiting.LoginPolicy)
.WithTags("Authentication")
.WithName("CompleteGoogleAuthentication")
.WithSummary("Conclui o vínculo Google e cria a sessão local protegida")
.Produces(StatusCodes.Status302Found)
.Produces(StatusCodes.Status404NotFound)
.Produces(StatusCodes.Status429TooManyRequests);

app.MapPost("/auth/login", async (
    LoginRequest request,
    LoginService loginService,
    GoogleAvatarService googleAvatar,
    AuthenticationSessionCookie sessionCookie,
    HttpContext httpContext,
    CancellationToken cancellationToken) =>
{
    SetAuthenticationResponseHeaders(httpContext.Response);

    var email = request.Email?.Trim();
    var errors = new Dictionary<string, string[]>();
    if (string.IsNullOrEmpty(email))
    {
        errors["email"] = ["Informe o e-mail."];
    }
    else if (request.Email!.Length > 254)
    {
        errors["email"] = ["O e-mail deve possuir até 254 caracteres."];
    }
    else if (!MailAddress.TryCreate(email, out var address) ||
             !string.Equals(address.Address, email, StringComparison.OrdinalIgnoreCase))
    {
        errors["email"] = ["Informe um e-mail válido."];
    }

    if (string.IsNullOrWhiteSpace(request.Password))
    {
        errors["password"] = ["Informe a senha."];
    }
    else if (request.Password.Length > 1024)
    {
        errors["password"] = ["A senha deve possuir até 1024 caracteres."];
    }

    if (errors.Count > 0)
    {
        return Results.ValidationProblem(errors);
    }

    var result = await loginService.AuthenticateAsync(
        email!,
        request.Password,
        cancellationToken);

    if (!result.IsSuccess)
    {
        return Results.Json(
            new LoginErrorResponse("Credenciais inválidas."),
            statusCode: StatusCodes.Status401Unauthorized);
    }

    sessionCookie.Append(
        httpContext.Response,
        result.RefreshToken!,
        result.SessionExpiresAtUtc!.Value);
    SetSessionDeadlineResponseHeaders(
        httpContext.Response,
        result.SessionObservedAtUtc!.Value,
        result.SessionInactivityExpiresAtUtc!.Value,
        result.SessionExpiresAtUtc.Value);

    return Results.Ok(new LoginResponse(
        result.AccessToken!,
        result.ExpiresAtUtc!.Value,
        SessionUserResponse(result.User!, googleAvatar, googleAvatarEnabled)));
})
.AllowAnonymous()
.RequireRateLimiting(ApiRateLimiting.LoginPolicy)
.WithTags("Authentication")
.WithName("Login")
.WithSummary("Autentica uma conta e inicia uma sessão renovável")
.Produces<LoginResponse>(StatusCodes.Status200OK)
.ProducesValidationProblem(StatusCodes.Status400BadRequest)
.Produces<LoginErrorResponse>(StatusCodes.Status401Unauthorized);

app.MapGet("/auth/csrf", (
    Microsoft.AspNetCore.Antiforgery.IAntiforgery antiforgery,
    HttpContext httpContext) =>
{
    SetAuthenticationResponseHeaders(httpContext.Response);
    var tokens = antiforgery.GetAndStoreTokens(httpContext);
    return Results.Ok(new CsrfTokenResponse(tokens.RequestToken!));
})
.AllowAnonymous()
.WithTags("Authentication")
.WithName("GetAuthenticationCsrfToken")
.WithSummary("Obtém o token CSRF para renovar ou encerrar a sessão")
.Produces<CsrfTokenResponse>(StatusCodes.Status200OK);

app.MapPost("/auth/refresh", async (
    AuthenticationSessionService sessionService,
    GoogleAvatarService googleAvatar,
    AuthenticationSessionCookie sessionCookie,
    Microsoft.AspNetCore.Antiforgery.IAntiforgery antiforgery,
    HttpContext httpContext,
    CancellationToken cancellationToken) =>
{
    SetAuthenticationResponseHeaders(httpContext.Response);

    if (!await IsAntiforgeryRequestValidAsync(antiforgery, httpContext))
    {
        return Results.BadRequest();
    }

    if (!sessionCookie.TryRead(httpContext.Request, out var refreshToken))
    {
        sessionCookie.Delete(httpContext.Response);
        return Results.Unauthorized();
    }

    var result = await sessionService.RenewAsync(
        refreshToken,
        cancellationToken);

    if (!result.IsSuccess)
    {
        sessionCookie.Delete(httpContext.Response);
        return Results.Unauthorized();
    }

    sessionCookie.Append(
        httpContext.Response,
        result.RefreshToken!,
        result.SessionExpiresAtUtc!.Value);
    SetSessionDeadlineResponseHeaders(
        httpContext.Response,
        result.SessionObservedAtUtc!.Value,
        result.SessionInactivityExpiresAtUtc!.Value,
        result.SessionExpiresAtUtc.Value);

    return Results.Ok(new LoginResponse(
        result.AccessToken!,
        result.ExpiresAtUtc!.Value,
        SessionUserResponse(result.User!, googleAvatar, googleAvatarEnabled)));
})
.AllowAnonymous()
.RequireRateLimiting(ApiRateLimiting.LoginPolicy)
.WithTags("Authentication")
.WithName("RefreshAuthenticationSession")
.WithSummary("Renova e rotaciona uma sessão autenticada")
.Produces<LoginResponse>(StatusCodes.Status200OK)
.Produces(StatusCodes.Status401Unauthorized);

app.MapGet("/auth/avatar", async (
    HttpContext httpContext,
    GoogleAvatarService googleAvatar,
    CancellationToken cancellationToken) =>
{
    httpContext.Response.Headers.CacheControl = "private, no-store";
    httpContext.Response.Headers.XContentTypeOptions = "nosniff";
    if (!googleAvatarEnabled)
    {
        return Results.NotFound();
    }

    if (!AuthenticatedUser.TryGetId(httpContext.User, out var userId) ||
        !Guid.TryParseExact(httpContext.User.FindFirstValue(AuthenticationClaimTypes.SessionFamilyId), "D", out var familyId))
    {
        return Results.Unauthorized();
    }

    var image = await googleAvatar.ReadAsync(userId, familyId, cancellationToken);
    return image is null ? Results.NotFound() : Results.File(image.Content, image.ContentType);
})
.RequireAuthorization()
.WithTags("Authentication")
.WithName("GetSessionAvatar")
.WithSummary("Obt?m a foto opcional da pr?pria sess?o")
.Produces(StatusCodes.Status200OK, contentType: "image/jpeg", additionalContentTypes: ["image/png", "image/webp"])
.Produces(StatusCodes.Status401Unauthorized)
.Produces(StatusCodes.Status404NotFound);

app.MapPost("/auth/logout", async (
    AuthenticationSessionService sessionService,
    AuthenticationSessionCookie sessionCookie,
    Microsoft.AspNetCore.Antiforgery.IAntiforgery antiforgery,
    HttpContext httpContext,
    CancellationToken cancellationToken) =>
{
    SetAuthenticationResponseHeaders(httpContext.Response);

    if (!await IsAntiforgeryRequestValidAsync(antiforgery, httpContext))
    {
        return Results.BadRequest();
    }

    sessionCookie.TryRead(httpContext.Request, out var refreshToken);
    await sessionService.EndAsync(refreshToken, cancellationToken);
    sessionCookie.Delete(httpContext.Response);
    return Results.NoContent();
})
.AllowAnonymous()
.WithTags("Authentication")
.WithName("Logout")
.WithSummary("Encerra e revoga a sessão renovável")
.Produces(StatusCodes.Status204NoContent);

app.MapPost("/auth/password", async (
    AuthenticatedPasswordChangeRequest request,
    AuthenticatedPasswordChangeService passwordChangeService,
    AuthenticationSessionCookie sessionCookie,
    HttpContext httpContext,
    CancellationToken cancellationToken) =>
{
    SetAuthenticationResponseHeaders(httpContext.Response);

    if (!AuthenticatedUser.TryGetId(httpContext.User, out var userId) ||
        !AuthenticatedUser.TryGetCredentialVersion(httpContext.User, out var credentialVersion))
    {
        return Results.Unauthorized();
    }

    var result = await passwordChangeService.ChangeAsync(
        userId,
        credentialVersion,
        request.CurrentPassword,
        request.NewPassword,
        cancellationToken);

    if (result.Status == AuthenticatedPasswordChangeStatus.Success)
    {
        sessionCookie.Delete(httpContext.Response);
        return Results.NoContent();
    }

    if (result.RetryAfter is { } retryAfter)
    {
        return PasswordConfirmationThrottling.ToResult(httpContext, retryAfter);
    }

    return result.Status switch
    {
        AuthenticatedPasswordChangeStatus.Unauthorized => Results.Unauthorized(),
        _ => Results.ValidationProblem(result.Errors)
    };
})
.RequireRateLimiting(ApiRateLimiting.PasswordChangePolicy)
.WithTags("Authentication")
.WithName("ChangeAuthenticatedPassword")
.WithSummary("Altera a senha da conta autenticada e revoga sessões anteriores")
.Produces(StatusCodes.Status204NoContent)
.ProducesValidationProblem(StatusCodes.Status400BadRequest)
.Produces(StatusCodes.Status401Unauthorized)
.Produces(StatusCodes.Status429TooManyRequests);

if (args.Contains("--bootstrap-admin", StringComparer.OrdinalIgnoreCase))
{
    await using var scope = app.Services.CreateAsyncScope();
    var bootstrapService = scope.ServiceProvider
        .GetRequiredService<BootstrapAdministratorService>();
    var bootstrapSection = app.Configuration.GetSection("BootstrapAdmin");
    var name = bootstrapSection["Name"];
    var email = bootstrapSection["Email"];
    var password = bootstrapSection["Password"];

    if (string.IsNullOrWhiteSpace(name) ||
        string.IsNullOrWhiteSpace(email) ||
        string.IsNullOrWhiteSpace(password))
    {
        throw new InvalidOperationException(
            "BootstrapAdmin:Name, BootstrapAdmin:Email e BootstrapAdmin:Password são obrigatórios para o provisionamento inicial.");
    }

    var status = await bootstrapService.BootstrapAsync(name, email, password);

    Console.WriteLine(status switch
    {
        BootstrapAdministratorStatus.Success =>
            "Administrador inicial criado. Remova as variáveis BootstrapAdmin do ambiente.",
        BootstrapAdministratorStatus.AlreadyInitialized =>
            "O banco já possui usuários; nenhum administrador foi criado.",
        _ => "Não foi possível criar o administrador inicial. Revise os valores informados."
    });

    return;
}

app.Run();

static Task WriteHealthResponse(HttpContext context, HealthReport report)
{
    context.Response.ContentType = "application/json";

    return context.Response.WriteAsJsonAsync(new
    {
        Status = report.Status.ToString(),
        Timestamp = DateTime.UtcNow
    });
}

static void SetAuthenticationResponseHeaders(HttpResponse response)
{
    response.Headers.CacheControl = "no-store";
    response.Headers.Pragma = "no-cache";
}

static void SetSessionDeadlineResponseHeaders(
    HttpResponse response,
    DateTime observedAtUtc,
    DateTime inactivityExpiresAtUtc,
    DateTime absoluteExpiresAtUtc)
{
    response.Headers["X-Session-Server-Time"] =
        observedAtUtc.ToString("O", CultureInfo.InvariantCulture);
    response.Headers["X-Session-Inactivity-Expires-At"] =
        inactivityExpiresAtUtc.ToString("O", CultureInfo.InvariantCulture);
    response.Headers["X-Session-Absolute-Expires-At"] =
        absoluteExpiresAtUtc.ToString("O", CultureInfo.InvariantCulture);
}

static async Task<bool> IsAntiforgeryRequestValidAsync(
    Microsoft.AspNetCore.Antiforgery.IAntiforgery antiforgery,
    HttpContext context)
{
    try
    {
        await antiforgery.ValidateRequestAsync(context);
        return true;
    }
    catch (Microsoft.AspNetCore.Antiforgery.AntiforgeryValidationException)
    {
        return false;
    }
}

static LoginUserResponse SessionUserResponse(LoginUser user, GoogleAvatarService avatar, bool enabled) =>
    new(user.Id, user.Email, user.ProfileName, user.RequiresPasswordChange,
        enabled ? JsonSerializer.SerializeToElement(avatar.GetPath(user.Id, user.SessionFamilyId)) : null);

public partial class Program
{
}

public sealed record LoginRequest(string Email, string Password);
public sealed record AuthenticatedPasswordChangeRequest(
    string CurrentPassword,
    string NewPassword);
public sealed record LoginResponse(
    string AccessToken,
    DateTime ExpiresAtUtc,
    LoginUserResponse User);
public sealed record LoginUserResponse(
    int Id,
    string Email,
    string ProfileName,
    bool RequiresPasswordChange,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] JsonElement? AvatarUrl);
public sealed record LoginErrorResponse(string Message);
public sealed record CsrfTokenResponse(string RequestToken);
public sealed record AuthenticationProvidersResponse(bool GoogleEnabled);
