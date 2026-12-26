using System.Net;
using System.Net.Http.Json;
using System.Security.Cryptography;
using ControleAcessoVeiculos.API.Security;
using Microsoft.AspNetCore.Authentication.OpenIdConnect;
using Microsoft.AspNetCore.WebUtilities;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.IdentityModel.Protocols;
using Microsoft.IdentityModel.Protocols.OpenIdConnect;
using Microsoft.IdentityModel.Tokens;

namespace ControleAcessoVeiculos.IntegrationTests;

// Fictional provider for the real OIDC middleware. It never contacts Google.
internal static class FakeGoogleProvider
{
    public static void Configure(IServiceCollection services, SecurityKey key, FakeGoogleTokenHandler handler) =>
        services.PostConfigure<OpenIdConnectOptions>(GoogleOidcOptions.Scheme, options =>
        {
            var configuration = new OpenIdConnectConfiguration
            {
                Issuer = "https://provider.example.test",
                AuthorizationEndpoint = "https://provider.example.test/authorize",
                TokenEndpoint = "https://provider.example.test/token"
            };
            configuration.SigningKeys.Add(key);
            options.ConfigurationManager = new StaticConfigurationManager<OpenIdConnectConfiguration>(configuration);
            options.Backchannel = new HttpClient(handler, disposeHandler: false);
        });
}

internal sealed class FakeGoogleTokenHandler : HttpMessageHandler
{
    public string IdToken { get; set; } = string.Empty;
    public string CodeChallenge { get; set; } = string.Empty;
    public int RequestCount { get; private set; }

    protected override async Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken)
    {
        RequestCount++;
        Assert.Equal(HttpMethod.Post, request.Method);
        Assert.Equal("https://provider.example.test/token", request.RequestUri?.AbsoluteUri);
        var form = QueryHelpers.ParseQuery(await request.Content!.ReadAsStringAsync(cancellationToken));
        Assert.Equal("authorization_code", form["grant_type"].ToString());
        Assert.Equal("fictional-code", form["code"].ToString());
        Assert.False(string.IsNullOrEmpty(form["code_verifier"]));
        var verifier = System.Text.Encoding.ASCII.GetBytes(form["code_verifier"].ToString());
        Assert.Equal(CodeChallenge, Base64UrlEncoder.Encode(SHA256.HashData(verifier)));
        return new HttpResponseMessage(HttpStatusCode.OK)
        {
            Content = JsonContent.Create(new
            {
                access_token = "fictional-provider-access-token",
                token_type = "Bearer",
                expires_in = 300,
                id_token = IdToken
            })
        };
    }
}
