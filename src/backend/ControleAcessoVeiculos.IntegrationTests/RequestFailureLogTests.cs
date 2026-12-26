using System.Net;
using System.Net.Http.Json;
using ControleAcessoVeiculos.Application.AdministrativeReports;
using ControleAcessoVeiculos.Application.Authorization;
using ControleAcessoVeiculos.Domain.Entities;
using ControleAcessoVeiculos.Infrastructure.Data;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;
using Npgsql;

namespace ControleAcessoVeiculos.IntegrationTests;

[Collection(IntegrationTestCollection.Name)]
public sealed class RequestFailureLogTests(ApiFactory factory)
{
    private const string Sensitive = "Maria Fictícia ABC1D23 maria@example.test";
    private static readonly object Period = new
    {
        from = "2001-01-01",
        to = "2001-01-02",
        currentPassword = TestSession.Password
    };

    private static CancellationToken Ct => TestContext.Current.CancellationToken;

    [Theory]
    [InlineData("dbo.registros_acesso")]
    [InlineData("dbo.usuarios")] // Read while the token is validated, before the endpoint.
    public async Task RequestCancelledByTheClientIsNotAnError(string table)
    {
        using var logs = new AllCategoriesLogProvider();
        await using var application = CreateApplication(logs);
        using var session = await TestSession.SignInAsync(application, ProfileNames.Doorman);
        await using var blocker = await OpenConnectionAsync();
        await using var transaction = await blocker.BeginTransactionAsync(Ct);
        await using (var block = new NpgsqlCommand(
            $"LOCK TABLE {table} IN ACCESS EXCLUSIVE MODE", blocker, transaction))
            await block.ExecuteNonQueryAsync(Ct);
        logs.Clear();

        using var cancellation = new CancellationTokenSource();
        var request = session.Client.GetAsync("/access-records/open", cancellation.Token);
        await using (var waiting = new NpgsqlCommand(
            $"SELECT EXISTS (SELECT 1 FROM pg_locks WHERE NOT granted AND relation = '{table}'::regclass)",
            blocker, transaction))
            await WaitAsync(async () => (bool)(await waiting.ExecuteScalarAsync(Ct))!);
        await cancellation.CancelAsync();
        await Assert.ThrowsAnyAsync<OperationCanceledException>(() => request);

        await WaitAsync(() => Task.FromResult(
            logs.Messages.Any(message => message.Contains("GET /access-records/open with ", StringComparison.Ordinal))));
        Assert.Contains(logs.Messages, message => message.Contains("/access-records/open with 499 in", StringComparison.Ordinal));
        Assert.DoesNotContain(logs.Entries, entry => entry.Level > LogLevel.Information);
    }

    [Fact]
    public async Task CancellationThatDidNotComeFromTheClientIsStillAnError()
    {
        using var logs = new AllCategoriesLogProvider();
        await using var application = CreateApplication(logs, _ => throw new OperationCanceledException(Sensitive));
        using var session = await TestSession.SignInAsync(application, ProfileNames.Doorman);

        using var response = await session.Client.GetAsync("/__tests/failure", Ct);

        Assert.Equal(HttpStatusCode.InternalServerError, response.StatusCode);
        AssertCauses(logs, typeof(OperationCanceledException).FullName!);
    }

    [Fact]
    public async Task DatabaseErrorRecordsTheCodeAndTheFramesWithoutTheRejectedValue()
    {
        using var logs = new AllCategoriesLogProvider();
        await using var application = CreateApplication(logs, async context =>
            await context.RequestServices.GetRequiredService<ControleAcessoVeiculosDbContext>()
                .Database.ExecuteSqlAsync($"SELECT CAST({Sensitive} AS integer)", context.RequestAborted));
        using var session = await TestSession.SignInAsync(application, ProfileNames.Doorman);

        using var response = await session.Client.GetAsync("/__tests/failure?name=Maria", Ct);

        Assert.Equal(HttpStatusCode.InternalServerError, response.StatusCode);
        AssertCauses(logs, "Npgsql.PostgresException[22P02]");
    }

    [Fact]
    public async Task WrappedDatabaseErrorRecordsTheWholeChain()
    {
        using var logs = new AllCategoriesLogProvider();
        await using var application = CreateApplication(logs, async context =>
        {
            var db = context.RequestServices.GetRequiredService<ControleAcessoVeiculosDbContext>();
            db.Perfis.Add(new Perfil(ProfileNames.Doorman));
            await db.SaveChangesAsync(context.RequestAborted);
        });
        using var session = await TestSession.SignInAsync(application, ProfileNames.Doorman);

        using var response = await session.Client.GetAsync("/__tests/failure", Ct);

        Assert.Equal(HttpStatusCode.InternalServerError, response.StatusCode);
        AssertCauses(logs,
            "Microsoft.EntityFrameworkCore.DbUpdateException < Npgsql.PostgresException[23505]");
        Assert.DoesNotContain(logs.Messages, message => message.Contains("duplicate key", StringComparison.Ordinal));
        // A failed command stays in the log, without its parameters.
        Assert.Contains(logs.Entries, entry =>
            entry is { Category: "Microsoft.EntityFrameworkCore.Database.Command", Level: LogLevel.Error });
    }

    [Fact]
    public async Task FailureAfterTheResponseStartedIsRecordedWithoutTheMessage()
    {
        using var logs = new AllCategoriesLogProvider();
        await using var application = CreateApplication(logs, async context =>
        {
            await context.Response.WriteAsync("início", context.RequestAborted);
            await context.Response.Body.FlushAsync(context.RequestAborted);
            throw new InvalidOperationException(Sensitive);
        });
        using var session = await TestSession.SignInAsync(application, ProfileNames.Doorman);

        await Assert.ThrowsAnyAsync<Exception>(() => session.Client.GetStringAsync("/__tests/failure", Ct));

        await WaitAsync(() => Task.FromResult(logs.Entries.Any(entry => entry.Level == LogLevel.Error)));
        AssertCauses(logs, typeof(InvalidOperationException).FullName!);
    }

    [Fact]
    public async Task PdfRenderingFailureLeavesAWarning()
    {
        using var logs = new AllCategoriesLogProvider();
        await using var application = CreateApplication(logs, configure: services =>
            services.AddSingleton<IAdministrativeReportPdfRenderer>(new FailingRenderer()));
        using var session = await TestSession.SignInAsync(application, ProfileNames.TransportationDepartment);

        using var response = await session.Client.PostAsJsonAsync("/reports/vehicle-movements/pdf", Period, Ct);

        Assert.Equal(HttpStatusCode.ServiceUnavailable, response.StatusCode);
        AssertWarning(logs, "VehicleMovements", nameof(AdministrativeReportRenderingException));
    }

    [Fact]
    public async Task PdfAuditFailureLeavesAWarning()
    {
        using var logs = new AllCategoriesLogProvider();
        await using var application = CreateApplication(logs);
        using var session = await TestSession.SignInAsync(application, ProfileNames.TransportationDepartment);
        await using var connection = await OpenConnectionAsync();
        await ExecuteAsync(connection, $"""
            CREATE FUNCTION dbo.reject_report_audit() RETURNS trigger AS $f$
            BEGIN RAISE EXCEPTION '{Sensitive}'; END; $f$ LANGUAGE plpgsql;
            CREATE TRIGGER reject_report_audit BEFORE INSERT ON dbo.auditorias FOR EACH ROW
            WHEN (NEW.entidade = 'AdministrativeReport') EXECUTE FUNCTION dbo.reject_report_audit();
            """);
        try
        {
            using var response = await session.Client.PostAsJsonAsync("/reports/institutional-fleet/pdf", Period, Ct);
            Assert.Equal(HttpStatusCode.ServiceUnavailable, response.StatusCode);
        }
        finally
        {
            await ExecuteAsync(connection, "DROP TRIGGER reject_report_audit ON dbo.auditorias; DROP FUNCTION dbo.reject_report_audit();");
        }

        AssertWarning(logs, "InstitutionalFleet", "Npgsql.PostgresException[P0001]");
    }

    private static void AssertCauses(AllCategoriesLogProvider logs, string causes)
    {
        var failure = Assert.Single(logs.Entries, entry =>
            entry.Level == LogLevel.Error && entry.Category.StartsWith("ControleAcessoVeiculos", StringComparison.Ordinal));
        Assert.Contains(causes, failure.Message, StringComparison.Ordinal);
        Assert.Contains(nameof(RequestFailureLogTests), failure.Message, StringComparison.Ordinal);
        // One line, so the publisher of the completion records keeps reading line by line.
        Assert.DoesNotContain('\n', failure.Message.TrimEnd());
        AssertNothingSensitive(logs);
    }

    private static void AssertWarning(AllCategoriesLogProvider logs, params string[] parts)
    {
        var warning = Assert.Single(logs.Entries, entry =>
            entry.Level == LogLevel.Warning && entry.Category.StartsWith("ControleAcessoVeiculos", StringComparison.Ordinal));
        Assert.All(parts, part => Assert.Contains(part, warning.Message, StringComparison.Ordinal));
        AssertNothingSensitive(logs);
    }

    private static void AssertNothingSensitive(AllCategoriesLogProvider logs)
    {
        foreach (var value in Sensitive.Split(' '))
            Assert.DoesNotContain(logs.Messages, message => message.Contains(value, StringComparison.OrdinalIgnoreCase));
    }

    private WebApplicationFactory<Program> CreateApplication(AllCategoriesLogProvider logs,
        RequestDelegate? failure = null, Action<IServiceCollection>? configure = null) =>
        factory.WithWebHostBuilder(builder => builder.ConfigureServices(services =>
        {
            services.AddSingleton<ILoggerProvider>(logs);
            if (failure is not null)
                services.AddTransient<IStartupFilter>(_ => new FailureFilter(failure));
            configure?.Invoke(services);
        }));

    private async Task<NpgsqlConnection> OpenConnectionAsync()
    {
        using var scope = factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<ControleAcessoVeiculosDbContext>();
        var connection = new NpgsqlConnection(db.Database.GetConnectionString());
        await connection.OpenAsync(Ct);
        return connection;
    }

    private static async Task ExecuteAsync(NpgsqlConnection connection, string sql)
    {
        await using var command = new NpgsqlCommand(sql, connection);
        await command.ExecuteNonQueryAsync(Ct);
    }

    private static async Task WaitAsync(Func<Task<bool>> condition)
    {
        for (var attempt = 0; attempt < 200; attempt++)
        {
            if (await condition()) return;
            await Task.Delay(50, Ct);
        }

        Assert.Fail("A condição esperada não ocorreu em dez segundos.");
    }

    private sealed class FailureFilter(RequestDelegate failure) : IStartupFilter
    {
        public Action<IApplicationBuilder> Configure(Action<IApplicationBuilder> next) => application =>
        {
            next(application);
            application.Map("/__tests/failure", branch => branch.Run(failure));
        };
    }

    private sealed class FailingRenderer : IAdministrativeReportPdfRenderer
    {
        public byte[] RenderVehicleMovements(AdministrativeReportExport<VehicleMovementExportItem> report) =>
            throw new AdministrativeReportRenderingException();

        public byte[] RenderInstitutionalFleet(AdministrativeReportExport<InstitutionalFleetReportItem> report) =>
            throw new AdministrativeReportRenderingException();
    }
}
