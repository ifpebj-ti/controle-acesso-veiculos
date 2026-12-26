using System.Text.Json;
using ControleAcessoVeiculos.Application.Auditing;
using ControleAcessoVeiculos.Domain.Entities;
using ControleAcessoVeiculos.Infrastructure.Data;
using Microsoft.EntityFrameworkCore;

namespace ControleAcessoVeiculos.Infrastructure.Auditing;

/// <summary>
/// Names who acted and what each audit row of a page is about. Every kind of record is read
/// once per page, so the number of queries does not depend on the number of rows.
/// The values are the current ones: the audit row itself is never rewritten.
/// </summary>
internal sealed class AuditTrailContext(ControleAcessoVeiculosDbContext dbContext, AuditTrailScope scope)
{
    private const string ReportEntity = "AdministrativeReport";

    /// <summary>People that both profiles already read in the driver screens.</summary>
    private static readonly HashSet<string> DriverSources =
        new(["institutional-driver-authorization", "campus-driver-registry"], StringComparer.Ordinal);

    public async Task<IReadOnlyList<AuditTrailRecord>> DescribeAsync(
        IReadOnlyList<AuditTrailRecord> rows, CancellationToken cancellationToken)
    {
        // Only the complete scope lists accounts, on the users screen.
        var accountIds = scope == AuditTrailScope.Complete ? Ids(rows, nameof(Usuario)) : [];
        var accounts = await ReadAccountsAsync(
            [.. rows.Select(row => row.ActorUserId).OfType<int>().Union(accountIds)], cancellationToken);
        var subjects = new Dictionary<string, Dictionary<int, AuditTrailSubject>>(StringComparer.Ordinal)
        {
            [nameof(Usuario)] = accountIds.Where(accounts.ContainsKey)
                .ToDictionary(id => id, id => new AuditTrailSubject(null, accounts[id].Name)),
            [nameof(Veiculo)] = await ReadAsync(rows, nameof(Veiculo), ids =>
                from vehicle in dbContext.Veiculos
                where ids.Contains(vehicle.Id)
                select new SubjectRow(vehicle.Id, vehicle.Placa, vehicle.IdentificacaoVeiculo), cancellationToken),
            [nameof(RegistroAcesso)] = await ReadAsync(rows, nameof(RegistroAcesso), ReadAccesses, cancellationToken),
            // This row points to the access it transcribed.
            [nameof(ReconciliacaoContingencia)] = await ReadAsync(
                rows, nameof(ReconciliacaoContingencia), ReadAccesses, cancellationToken),
            [nameof(SolicitacaoCorrecaoAcesso)] = await ReadAsync(rows, nameof(SolicitacaoCorrecaoAcesso), ids =>
                from request in dbContext.SolicitacoesCorrecaoAcesso
                join access in dbContext.RegistrosAcesso on request.RegistroAcessoId equals access.Id
                join vehicle in dbContext.Veiculos on access.VeiculoId equals vehicle.Id
                where ids.Contains(request.Id)
                select new SubjectRow(request.Id, vehicle.Placa, vehicle.IdentificacaoVeiculo), cancellationToken),
            [nameof(UsoVeiculoInstitucional)] = await ReadAsync(rows, nameof(UsoVeiculoInstitucional), ids =>
                from usage in dbContext.UsosVeiculosInstitucionais
                join vehicle in dbContext.Veiculos on usage.VeiculoId equals vehicle.Id
                where ids.Contains(usage.Id)
                select new SubjectRow(usage.Id, vehicle.Placa, vehicle.IdentificacaoVeiculo), cancellationToken),
            [nameof(SolicitacaoCorrecaoQuilometragem)] = await ReadAsync(
                rows, nameof(SolicitacaoCorrecaoQuilometragem), ids =>
                from request in dbContext.SolicitacoesCorrecaoQuilometragem
                join usage in dbContext.UsosVeiculosInstitucionais
                    on request.UsoVeiculoInstitucionalId equals usage.Id
                join vehicle in dbContext.Veiculos on usage.VeiculoId equals vehicle.Id
                where ids.Contains(request.Id)
                select new SubjectRow(request.Id, vehicle.Placa, vehicle.IdentificacaoVeiculo), cancellationToken),
            [nameof(EventoAcesso)] = await ReadAsync(rows, nameof(EventoAcesso), ids =>
                from item in dbContext.EventosAcesso
                where ids.Contains(item.Id)
                select new SubjectRow(item.Id, null, item.Nome), cancellationToken),
            [nameof(MotoristaInstitucional)] = await ReadAsync(rows, nameof(MotoristaInstitucional), ids =>
                from driver in dbContext.MotoristasInstitucionais
                join person in dbContext.Pessoas on driver.PessoaId equals person.Id
                where ids.Contains(driver.Id)
                select new SubjectRow(driver.Id, null, person.Nome), cancellationToken),
            [nameof(Pessoa)] = await ReadAsync([.. rows.Where(IsDriver)], nameof(Pessoa), ids =>
                from person in dbContext.Pessoas
                where ids.Contains(person.Id)
                select new SubjectRow(person.Id, null, person.Nome), cancellationToken),
            [nameof(IncidenteContingencia)] = await ReadAsync(rows, nameof(IncidenteContingencia), ids =>
                from sheet in dbContext.IncidentesContingencia
                where ids.Contains(sheet.Id)
                select new SubjectRow(sheet.Id, null, sheet.ReferenciaPapel), cancellationToken)
        };

        return [.. rows.Select(row =>
        {
            var actor = row.ActorUserId is { } id ? accounts.GetValueOrDefault(id) : null;
            return row with
            {
                ActorName = actor?.Name,
                ActorProfile = actor?.Profile,
                Subject = row.Entity == nameof(Pessoa) && !IsDriver(row)
                    ? null
                    : subjects.GetValueOrDefault(row.Entity)?.GetValueOrDefault(row.RecordId),
                Report = row.Entity == ReportEntity ? ReadReport(row.Details) : null
            };
        })];
    }

    private IQueryable<SubjectRow> ReadAccesses(int[] ids) =>
        from access in dbContext.RegistrosAcesso
        join vehicle in dbContext.Veiculos on access.VeiculoId equals vehicle.Id
        where ids.Contains(access.Id)
        select new SubjectRow(access.Id, vehicle.Placa, vehicle.IdentificacaoVeiculo);

    private Task<Dictionary<int, AccountRow>> ReadAccountsAsync(
        int[] ids, CancellationToken cancellationToken) =>
        ids.Length == 0
            ? Task.FromResult(new Dictionary<int, AccountRow>())
            : (from user in dbContext.Usuarios
               join person in dbContext.Pessoas on user.PessoaId equals person.Id
               join profile in dbContext.Perfis on user.PerfilId equals profile.Id
               where ids.Contains(user.Id)
               select new AccountRow(user.Id, person.Nome, profile.Nome))
                .ToDictionaryAsync(account => account.Id, cancellationToken);

    private static async Task<Dictionary<int, AuditTrailSubject>> ReadAsync(
        IReadOnlyList<AuditTrailRecord> rows, string entity,
        Func<int[], IQueryable<SubjectRow>> query, CancellationToken cancellationToken)
    {
        var ids = Ids(rows, entity);
        return ids.Length == 0
            ? []
            : await query(ids).ToDictionaryAsync(
                subject => subject.Id, subject => new AuditTrailSubject(subject.Plate, subject.Name), cancellationToken);
    }

    private static int[] Ids(IReadOnlyList<AuditTrailRecord> rows, string entity) =>
        [.. rows.Where(row => row.Entity == entity).Select(row => row.RecordId).Distinct()];

    private static bool IsDriver(AuditTrailRecord row) =>
        row.Entity == nameof(Pessoa) &&
        ReadText(row.NewStateJson, "source") is [{ } source] && DriverSources.Contains(source);

    /// <summary>Takes the kind of report and its result. The consulted period stays out.</summary>
    private static AuditTrailReport? ReadReport(string? details) =>
        ReadText(details, "Operation", "ReportType", "Result") is [{ } operation, { } type, { } result]
            ? new(operation, type, result)
            : null;

    /// <summary>Returns the text of each property, or null where it is absent or has another format.</summary>
    private static string?[] ReadText(string? json, params string[] names)
    {
        if (json is null) return new string?[names.Length];
        try
        {
            using var document = JsonDocument.Parse(json);
            var root = document.RootElement;
            return [.. names.Select(name =>
                root.ValueKind == JsonValueKind.Object && root.TryGetProperty(name, out var value) &&
                    value.ValueKind == JsonValueKind.String
                    ? value.GetString()
                    : null)];
        }
        catch (JsonException)
        {
            return new string?[names.Length];
        }
    }

    private sealed record AccountRow(int Id, string Name, string Profile);

    private sealed record SubjectRow(int Id, string? Plate, string? Name);
}
