using System.Diagnostics.CodeAnalysis;
using System.Globalization;
using System.IdentityModel.Tokens.Jwt;
using System.Security.Claims;
using ControleAcessoVeiculos.Application.AdministrativeReports;
using ControleAcessoVeiculos.Application.Authentication;

namespace ControleAcessoVeiculos.API.Security;

public static class AuthenticatedUser
{
    public static bool TryGetId(ClaimsPrincipal principal, out int userId) =>
        int.TryParse(principal.FindFirstValue(JwtRegisteredClaimNames.Sub), out userId) &&
        userId > 0;

    public static bool TryGetCredentialVersion(ClaimsPrincipal principal, out int credentialVersion) =>
        int.TryParse(
            principal.FindFirstValue(AuthenticationClaimTypes.CredentialVersion),
            NumberStyles.None,
            CultureInfo.InvariantCulture,
            out credentialVersion) &&
        credentialVersion > 0;

    public static bool TryGetReportExportSession(
        ClaimsPrincipal principal,
        [NotNullWhen(true)] out ReportExportSession? session)
    {
        session = TryGetId(principal, out var userId) &&
            TryGetCredentialVersion(principal, out var credentialVersion) &&
            Guid.TryParseExact(
                principal.FindFirstValue(AuthenticationClaimTypes.SessionFamilyId), "D", out var familyId)
                ? new ReportExportSession(userId, credentialVersion, familyId)
                : null;
        return session is not null;
    }
}
