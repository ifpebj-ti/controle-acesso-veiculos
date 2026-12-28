using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json;
using ControleAcessoVeiculos.Application.Authentication;
using ControleAcessoVeiculos.Domain.Entities;
using ControleAcessoVeiculos.Infrastructure.Data;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;

namespace ControleAcessoVeiculos.IntegrationTests;

/// <summary>Signs in a new fictitious account, so a test does not depend on another one.</summary>
internal sealed record TestSession(int UserId, string Name, string Email, HttpClient Client) : IDisposable
{
    public const string Password = "Fictitious-Test-Only-123!";

    public static async Task<TestSession> SignInAsync(WebApplicationFactory<Program> application, string profileName)
    {
        var ct = TestContext.Current.CancellationToken;
        using var scope = application.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<ControleAcessoVeiculosDbContext>();
        var profile = await db.Perfis.SingleOrDefaultAsync(item => item.Nome == profileName, ct);
        if (profile is null)
        {
            profile = new Perfil(profileName);
            db.Perfis.Add(profile);
        }

        var person = new Pessoa($"Operador fictício {Guid.NewGuid():N}");
        db.Pessoas.Add(person);
        await db.SaveChangesAsync(ct);
        var email = $"session-{Guid.NewGuid():N}@example.test";
        var hash = scope.ServiceProvider.GetRequiredService<IPasswordHashService>().Hash(Password);
        var user = new Usuario(email, hash, person.Id, profile.Id);
        db.Usuarios.Add(user);
        await db.SaveChangesAsync(ct);

        var client = application.CreateClient();
        var login = await client.PostAsJsonAsync("/auth/login", new { email, password = Password }, ct);
        login.EnsureSuccessStatusCode();
        using var body = JsonDocument.Parse(await login.Content.ReadAsStringAsync(ct));
        client.DefaultRequestHeaders.Authorization =
            new AuthenticationHeaderValue("Bearer", body.RootElement.GetProperty("accessToken").GetString());
        return new(user.Id, person.Nome, email, client);
    }

    public void Dispose() => Client.Dispose();
}
