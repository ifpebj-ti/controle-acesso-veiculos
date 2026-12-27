using System.Net;
using System.Text.Json;

namespace ControleAcessoVeiculos.IntegrationTests;

/// <summary>Tests write the code as text, so renaming a published code fails here.</summary>
internal static class ConflictAssert
{
    public static async Task HasCodeAsync(HttpResponseMessage response, string code)
    {
        Assert.Equal(HttpStatusCode.Conflict, response.StatusCode);
        using var body = JsonDocument.Parse(
            await response.Content.ReadAsStringAsync(TestContext.Current.CancellationToken));
        Assert.True(body.RootElement.TryGetProperty("code", out var actual), "The conflict has no code.");
        Assert.Equal(code, actual.GetString());
        // The published screen still reads the message.
        Assert.False(string.IsNullOrWhiteSpace(body.RootElement.GetProperty("message").GetString()));
    }
}
