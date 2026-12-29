using ControleAcessoVeiculos.Application.InstitutionalVehicleUsages;
using ControleAcessoVeiculos.Domain.Entities;
using ControleAcessoVeiculos.Domain.Enums;
using ControleAcessoVeiculos.Infrastructure.Data;
using Microsoft.EntityFrameworkCore;
using Npgsql;
using System.Text.Json;

namespace ControleAcessoVeiculos.Infrastructure.InstitutionalVehicleUsages;

public sealed class InstitutionalVehicleUsageStore(
    ControleAcessoVeiculosDbContext dbContext) : IInstitutionalVehicleUsageStore
{
    private const string OpenVehicleIndex = "ux_usos_institucionais_veiculo_aberto";
    private const string OpenDriverIndex = "ux_usos_institucionais_motorista_aberto";

    public async Task<InstitutionalVehicleDepartureStoreResult> TryRegisterDepartureAsync(
        int vehicleId,
        int driverId,
        int departureMileage,
        string itinerary,
        int actorUserId,
        DateTime departureAtUtc,
        CancellationToken cancellationToken)
    {
        await using var transaction = await dbContext.Database.BeginTransactionAsync(
            cancellationToken);

        try
        {
            // Same lock as general entries, so one operation sees the other one's record.
            var vehicle = await dbContext.Veiculos
                .FromSqlInterpolated(
                    $"SELECT * FROM dbo.veiculos WHERE id = {vehicleId} FOR NO KEY UPDATE")
                .SingleOrDefaultAsync(cancellationToken);
            var driver = await dbContext.Pessoas.SingleOrDefaultAsync(
                item => item.Id == driverId && item.Ativo &&
                    dbContext.MotoristasInstitucionais.Any(authorization =>
                        authorization.PessoaId == item.Id && authorization.Ativo),
                cancellationToken);

            if (vehicle is null || !vehicle.Ativo || !vehicle.EhInstitucional ||
                driver is null)
            {
                return new InstitutionalVehicleDepartureStoreResult(
                    InstitutionalVehicleDepartureStoreStatus.NotFound,
                    null);
            }

            if (await FindOpenConflictAsync(vehicleId, driverId, cancellationToken)
                is { } conflict)
            {
                return ConflictDeparture(conflict);
            }

            var usage = new UsoVeiculoInstitucional(
                vehicleId,
                driverId,
                departureAtUtc,
                departureMileage,
                itinerary,
                actorUserId);
            dbContext.UsosVeiculosInstitucionais.Add(usage);
            await dbContext.SaveChangesAsync(cancellationToken);

            dbContext.Auditorias.Add(CreateDepartureAudit(
                usage,
                actorUserId,
                departureAtUtc));
            await dbContext.SaveChangesAsync(cancellationToken);
            await transaction.CommitAsync(cancellationToken);

            return new InstitutionalVehicleDepartureStoreResult(
                InstitutionalVehicleDepartureStoreStatus.Success,
                Map(usage, vehicle, driver));
        }
        catch (DbUpdateException exception)
            when (exception.InnerException is PostgresException
            {
                SqlState: PostgresErrorCodes.UniqueViolation,
                ConstraintName: OpenVehicleIndex or OpenDriverIndex
            })
        {
            await transaction.RollbackAsync(cancellationToken);

            // PostgreSQL reports only one violated index. Checking again keeps the same
            // precedence as the sequential path; the index name covers a usage that was
            // returned in the meantime.
            var violatedIndex = ((PostgresException)exception.InnerException).ConstraintName;
            var conflict = await FindOpenConflictAsync(vehicleId, driverId, cancellationToken)
                ?? (violatedIndex == OpenDriverIndex
                    ? InstitutionalVehicleDepartureStoreStatus.DriverConflict
                    : InstitutionalVehicleDepartureStoreStatus.VehicleConflict);
            return ConflictDeparture(conflict);
        }
    }

    public async Task<IReadOnlyList<InstitutionalVehicleUsageRecord>> ListOpenAsync(
        CancellationToken cancellationToken) =>
        await Project(dbContext.UsosVeiculosInstitucionais
                .AsNoTracking()
                .Where(item => item.Status != StatusUsoVeiculoInstitucional.Concluido)
                .OrderBy(item => item.DataHoraSaida))
            .ToListAsync(cancellationToken);

    public async Task<PagedInstitutionalVehicleUsageResult> SearchAsync(
        InstitutionalVehicleUsageSearchCriteria criteria,
        CancellationToken cancellationToken)
    {
        var usages = dbContext.UsosVeiculosInstitucionais
            .AsNoTracking()
            .Where(item => item.DataHoraSaida >= criteria.FromUtc &&
                item.DataHoraSaida <= criteria.ToUtc);

        if (criteria.VehicleId is { } vehicleId)
        {
            usages = usages.Where(item => item.VeiculoId == vehicleId);
        }

        if (criteria.DriverId is { } driverId)
        {
            usages = usages.Where(item => item.MotoristaId == driverId);
        }

        if (criteria.Plate is not null)
        {
            usages = usages.Where(item => dbContext.Veiculos.Any(vehicle =>
                vehicle.Id == item.VeiculoId &&
                vehicle.Placa != null &&
                vehicle.Placa.StartsWith(criteria.Plate)));
        }

        if (criteria.VehicleIdentification is not null)
        {
            usages = usages.Where(item => dbContext.Veiculos.Any(vehicle =>
                vehicle.Id == item.VeiculoId &&
                vehicle.IdentificacaoVeiculo == criteria.VehicleIdentification));
        }

        if (criteria.MileageUnderReview is { } underReview)
        {
            usages = usages.Where((UsoVeiculoInstitucional item) =>
                (item.QuilometragemEntrada != null &&
                    item.QuilometragemEntrada < item.QuilometragemSaida) == underReview);
        }

        var totalCount = await usages.CountAsync(cancellationToken);
        var items = await Project(usages
                .OrderByDescending(item => item.DataHoraSaida)
                .ThenByDescending(item => item.Id)
                .Skip((criteria.Page - 1) * criteria.PageSize)
                .Take(criteria.PageSize))
            .ToListAsync(cancellationToken);
        var totalPages = totalCount == 0
            ? 0
            : ((totalCount - 1) / criteria.PageSize) + 1;

        return new(
            items,
            criteria.Page,
            criteria.PageSize,
            totalCount,
            totalPages);
    }

    public async Task<InstitutionalVehicleReturnStoreResult> TryRegisterReturnAsync(
        int usageId,
        int returnMileage,
        bool departureMileageDisputed,
        int actorUserId,
        DateTime returnAtUtc,
        CancellationToken cancellationToken)
    {
        await using var transaction = await dbContext.Database.BeginTransactionAsync(
            cancellationToken);

        var usage = await dbContext.UsosVeiculosInstitucionais
            .FromSqlInterpolated(
                $"SELECT * FROM dbo.usos_veiculos_institucionais WHERE id = {usageId} FOR UPDATE")
            .SingleOrDefaultAsync(cancellationToken);

        if (usage is null)
        {
            return new InstitutionalVehicleReturnStoreResult(
                InstitutionalVehicleReturnStoreStatus.NotFound,
                null);
        }

        if (usage.Status == StatusUsoVeiculoInstitucional.Concluido)
        {
            return new InstitutionalVehicleReturnStoreResult(
                InstitutionalVehicleReturnStoreStatus.Conflict,
                null);
        }

        if (returnMileage < usage.QuilometragemSaida && !departureMileageDisputed)
        {
            return new InstitutionalVehicleReturnStoreResult(
                InstitutionalVehicleReturnStoreStatus.InvalidMileage,
                null);
        }

        var previousStatus = usage.Status;
        usage.RegistrarRetorno(returnAtUtc, returnMileage, actorUserId, departureMileageDisputed);
        dbContext.Auditorias.Add(CreateReturnAudit(
            usage,
            previousStatus,
            actorUserId,
            returnAtUtc));
        await dbContext.SaveChangesAsync(cancellationToken);

        var result = await Project(dbContext.UsosVeiculosInstitucionais
                .AsNoTracking()
                .Where(item => item.Id == usageId))
            .SingleAsync(cancellationToken);

        await transaction.CommitAsync(cancellationToken);
        return new InstitutionalVehicleReturnStoreResult(
            InstitutionalVehicleReturnStoreStatus.Success,
            result);
    }

    // Vehicle conflicts take precedence over the driver: open usage first, then open access.
    private async Task<InstitutionalVehicleDepartureStoreStatus?> FindOpenConflictAsync(
        int vehicleId,
        int driverId,
        CancellationToken cancellationToken)
    {
        var openVehicleIds = await dbContext.UsosVeiculosInstitucionais
            .Where(item => item.Status != StatusUsoVeiculoInstitucional.Concluido &&
                (item.VeiculoId == vehicleId || item.MotoristaId == driverId))
            .Select(item => item.VeiculoId)
            .ToListAsync(cancellationToken);

        if (openVehicleIds.Contains(vehicleId))
        {
            return InstitutionalVehicleDepartureStoreStatus.VehicleConflict;
        }

        if (await dbContext.RegistrosAcesso.AnyAsync(
                item => item.VeiculoId == vehicleId &&
                    item.Status == StatusRegistroAcesso.Aberto,
                cancellationToken))
        {
            return InstitutionalVehicleDepartureStoreStatus.VehicleHasOpenAccess;
        }

        return openVehicleIds.Count > 0
            ? InstitutionalVehicleDepartureStoreStatus.DriverConflict
            : null;
    }

    private IQueryable<InstitutionalVehicleUsageRecord> Project(
        IQueryable<UsoVeiculoInstitucional> usages) =>
        from usage in usages
        join vehicle in dbContext.Veiculos.AsNoTracking()
            on usage.VeiculoId equals vehicle.Id
        join driver in dbContext.Pessoas.AsNoTracking()
            on usage.MotoristaId equals driver.Id
        select new InstitutionalVehicleUsageRecord(
            usage.Id,
            vehicle.Id,
            vehicle.Placa,
            vehicle.IdentificacaoVeiculo,
            driver.Id,
            driver.Nome,
            usage.DataHoraSaida,
            usage.QuilometragemSaida,
            usage.Itinerario,
            usage.DataHoraEntrada,
            usage.QuilometragemEntrada,
            usage.Status.ToString(),
            usage.CriadoPorId,
            usage.AtualizadoPorId);

    private static InstitutionalVehicleUsageRecord Map(
        UsoVeiculoInstitucional usage,
        Veiculo vehicle,
        Pessoa driver) =>
        new(
            usage.Id,
            vehicle.Id,
            vehicle.Placa,
            vehicle.IdentificacaoVeiculo,
            driver.Id,
            driver.Nome,
            usage.DataHoraSaida,
            usage.QuilometragemSaida,
            usage.Itinerario,
            usage.DataHoraEntrada,
            usage.QuilometragemEntrada,
            usage.Status.ToString(),
            usage.CriadoPorId,
            usage.AtualizadoPorId);

    private static Auditoria CreateDepartureAudit(
        UsoVeiculoInstitucional usage,
        int actorUserId,
        DateTime occurredAtUtc) =>
        new(
            occurredAtUtc,
            TipoAcaoAuditoria.Inclusao,
            nameof(UsoVeiculoInstitucional),
            usage.Id,
            actorUserId,
            dadosNovos: JsonSerializer.Serialize(new
            {
                status = StatusUsoVeiculoInstitucional.EmUso.ToString(),
                vehicleId = usage.VeiculoId,
                driverId = usage.MotoristaId,
                departureMileage = usage.QuilometragemSaida
            }),
            detalhes: "Institutional vehicle departure registered.");

    private static Auditoria CreateReturnAudit(
        UsoVeiculoInstitucional usage,
        StatusUsoVeiculoInstitucional previousStatus,
        int actorUserId,
        DateTime occurredAtUtc) =>
        new(
            occurredAtUtc,
            TipoAcaoAuditoria.Alteracao,
            nameof(UsoVeiculoInstitucional),
            usage.Id,
            actorUserId,
            dadosAnteriores: JsonSerializer.Serialize(new
            {
                status = previousStatus.ToString()
            }),
            dadosNovos: JsonSerializer.Serialize(new
            {
                status = StatusUsoVeiculoInstitucional.Concluido.ToString(),
                departureMileage = usage.QuilometragemSaida,
                returnMileage = usage.QuilometragemEntrada,
                departureMileageDisputed = usage.QuilometragemEntrada < usage.QuilometragemSaida
            }),
            detalhes: "Institutional vehicle return registered.");

    private static InstitutionalVehicleDepartureStoreResult ConflictDeparture(
        InstitutionalVehicleDepartureStoreStatus status) =>
        new(status, null);
}
