using System.Globalization;

namespace ControleAcessoVeiculos.API.Security;

public static class PasswordConfirmationThrottling
{
    public static IResult ToResult(HttpContext httpContext, TimeSpan retryAfter)
    {
        httpContext.Response.Headers.RetryAfter =
            Math.Max(1, (int)Math.Ceiling(retryAfter.TotalSeconds)).ToString(CultureInfo.InvariantCulture);
        httpContext.Response.Headers.CacheControl = "no-store";
        return Results.Problem(
            statusCode: StatusCodes.Status429TooManyRequests,
            title: "Limite de tentativas de confirmação excedido.",
            detail: "Aguarde antes de confirmar a senha atual novamente.");
    }
}
