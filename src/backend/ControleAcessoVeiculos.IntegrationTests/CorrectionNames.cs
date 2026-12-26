using System.Text.Json;

namespace ControleAcessoVeiculos.IntegrationTests;

internal static class CorrectionNames
{
    /// <summary>Checks the names in the list, in the detail and, for the requester, in the search by key.</summary>
    public static async Task AssertAsync(
        TestSession reader, string path, int id, Guid? key, string requestedBy, string? decidedBy)
    {
        var ct = TestContext.Current.CancellationToken;
        var bodies = new List<string>
        {
            await reader.Client.GetStringAsync($"{path}?pageSize=100", ct),
            await reader.Client.GetStringAsync($"{path}/{id}", ct)
        };
        if (key is not null) bodies.Add(await reader.Client.GetStringAsync($"{path}/by-key/{key}", ct));

        foreach (var body in bodies)
        {
            Assert.DoesNotContain("@example.test", body, StringComparison.OrdinalIgnoreCase);
            using var json = JsonDocument.Parse(body);
            var item = json.RootElement.TryGetProperty("items", out var items)
                ? Assert.Single(items.EnumerateArray(), row => row.GetProperty("id").GetInt32() == id)
                : json.RootElement;
            Assert.Equal(requestedBy, item.GetProperty("requestedByName").GetString());
            Assert.Equal(decidedBy, item.GetProperty("decidedByName").GetString());
        }
    }
}
