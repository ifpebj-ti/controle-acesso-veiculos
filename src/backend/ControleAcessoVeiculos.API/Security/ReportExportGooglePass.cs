using System.Data.Common;
using System.Security.Claims;
using ControleAcessoVeiculos.Application.AdministrativeReports;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.WebUtilities;

namespace ControleAcessoVeiculos.API.Security;

// The purpose travels in the encrypted OIDC state. A pass that carries it is finished inside the
// Google callback, before any external identity cookie exists, so it can never become a login.
public static class ReportExportGooglePass
{
    public const string FrontendPath = "/relatorios";
    private const string ItemKey = "cav.report-export-confirmation";

    public static async Task<string> CreateAuthorizationUrlAsync(HttpContext context, string confirmationId)
    {
        var properties = new AuthenticationProperties { RedirectUri = FrontendPath };
        properties.Items[ItemKey] = confirmationId;
        await context.ChallengeAsync(GoogleOidcOptions.Scheme, properties);

        // The caller sends the bearer token with fetch, so the page must navigate by itself.
        // The state and nonce cookies written by the challenge stay in this response.
        var url = context.Response.Headers.Location.ToString();
        context.Response.Headers.Remove("Location");
        context.Response.StatusCode = StatusCodes.Status200OK;
        return url;
    }

    public static bool TryGetId(AuthenticationProperties? properties, out string confirmationId)
    {
        confirmationId = string.Empty;
        return properties is not null &&
            properties.Items.TryGetValue(ItemKey, out confirmationId!) &&
            !string.IsNullOrEmpty(confirmationId);
    }

    public static Task CompleteAsync(HttpContext context, string confirmationId, ClaimsPrincipal? principal) =>
        FinishAsync(context, (service, cancellationToken) => service.CompleteAsync(
            confirmationId, principal?.FindFirstValue("sub"), cancellationToken));

    public static Task RejectAsync(
        HttpContext context,
        string confirmationId,
        ReportExportConfirmationState outcome) =>
        FinishAsync(context, (service, cancellationToken) => service.RejectAsync(
            confirmationId, outcome, cancellationToken));

    public static void Redirect(HttpContext context, ReportExportConfirmationState state)
    {
        context.Response.Headers.CacheControl = "no-store";
        context.Response.Redirect(
            QueryHelpers.AddQueryString(FrontendPath, "exportStatus", ToWireValue(state)));
    }

    public static string ToWireValue(ReportExportConfirmationState state) => state switch
    {
        ReportExportConfirmationState.None => "none",
        ReportExportConfirmationState.Pending => "pending",
        ReportExportConfirmationState.Confirmed => "confirmed",
        ReportExportConfirmationState.Expired => "expired",
        ReportExportConfirmationState.Cancelled => "cancelled",
        ReportExportConfirmationState.WrongAccount => "wrong-account",
        _ => "failed"
    };

    private static async Task FinishAsync(
        HttpContext context,
        Func<ReportExportConfirmationService, CancellationToken, Task<ReportExportConfirmationState>> finish)
    {
        var state = ReportExportConfirmationState.Failed;
        try
        {
            state = await finish(
                context.RequestServices.GetRequiredService<ReportExportConfirmationService>(),
                context.RequestAborted);
        }
        catch (Exception exception) when (exception is DbException or TimeoutException)
        {
            // The confirmation stays pending and expires; the person may start again.
        }

        Redirect(context, state);
    }
}
