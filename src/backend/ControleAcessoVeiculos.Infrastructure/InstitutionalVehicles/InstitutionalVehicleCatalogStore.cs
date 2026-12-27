using System.Text.Json;
using ControleAcessoVeiculos.Application.InstitutionalVehicles;
using ControleAcessoVeiculos.Domain.Entities;
using ControleAcessoVeiculos.Domain.Enums;
using ControleAcessoVeiculos.Infrastructure.Data;
using Microsoft.EntityFrameworkCore;
using Npgsql;

namespace ControleAcessoVeiculos.Infrastructure.InstitutionalVehicles;

public sealed class InstitutionalVehicleCatalogStore(
    ControleAcessoVeiculosDbContext dbContext)
    : IInstitutionalVehicleCatalogStore
{
    public async Task<InstitutionalVehicleStoreRegistration> TryCreateAsync(
        InstitutionalVehicleData vehicle,
        bool confirmFleetTransfer,
        int actorUserId,
        DateTime createdAtUtc,
        CancellationToken cancellationToken)
    {
        await using var transaction = await dbContext.Database.BeginTransactionAsync(
            cancellationToken);

        try
        {
            // Same lock as general entries, so an access cannot open during the transfer.
            var knownVehicle = vehicle.Plate is null
                ? null
                : await dbContext.Veiculos
                    .FromSqlInterpolated(
                        $"SELECT * FROM dbo.veiculos WHERE placa = {vehicle.Plate} FOR NO KEY UPDATE")
                    .SingleOrDefaultAsync(cancellationToken);
            if (knownVehicle is not null)
            {
                var status = await GetTransferStatusAsync(
                    knownVehicle, confirmFleetTransfer, cancellationToken);
                if (status != InstitutionalVehicleStoreRegistrationStatus.Success)
                {
                    return new(status, null);
                }

                Transfer(knownVehicle, vehicle, actorUserId, createdAtUtc);
                await dbContext.SaveChangesAsync(cancellationToken);
                await transaction.CommitAsync(cancellationToken);
                return new(status, Map(knownVehicle));
            }

            var entity = new Veiculo(
                vehicle.Plate,
                vehicle.VehicleType,
                vehicle.Identification,
                ehInstitucional: true,
                vehicle.Brand,
                vehicle.Model,
                vehicle.Color,
                vehicle.Year);
            dbContext.Veiculos.Add(entity);

            await dbContext.SaveChangesAsync(cancellationToken);

            dbContext.Auditorias.Add(new Auditoria(
                createdAtUtc,
                TipoAcaoAuditoria.Inclusao,
                nameof(Veiculo),
                entity.Id,
                actorUserId,
                dadosNovos: JsonSerializer.Serialize(new
                {
                    institutional = true,
                    hasPlate = entity.Placa is not null,
                    hasIdentification = entity.IdentificacaoVeiculo is not null
                }),
                detalhes: "Institutional vehicle created."));

            await dbContext.SaveChangesAsync(cancellationToken);
            await transaction.CommitAsync(cancellationToken);

            return new InstitutionalVehicleStoreRegistration(
                InstitutionalVehicleStoreRegistrationStatus.Success,
                Map(entity));
        }
        catch (DbUpdateException exception)
            when (exception.InnerException is PostgresException
            {
                SqlState: PostgresErrorCodes.UniqueViolation
            })
        {
            await transaction.RollbackAsync(cancellationToken);
            return new InstitutionalVehicleStoreRegistration(
                InstitutionalVehicleStoreRegistrationStatus.Conflict,
                null);
        }
    }

    public async Task<IReadOnlyList<InstitutionalVehicleRecord>> ListAsync(
        bool active,
        CancellationToken cancellationToken) =>
        await Project(dbContext.Veiculos
                .Where(vehicle => vehicle.EhInstitucional && vehicle.Ativo == active)
                .OrderBy(vehicle => vehicle.IdentificacaoVeiculo ?? vehicle.Placa)
                .ThenBy(vehicle => vehicle.Id))
            .ToListAsync(cancellationToken);

    public async Task<InstitutionalVehicleStoreUpdate> TryUpdateAsync(
        int vehicleId,
        InstitutionalVehicleData vehicle,
        DateTime? expectedVersionUtc,
        int actorUserId,
        DateTime updatedAtUtc,
        CancellationToken cancellationToken)
    {
        await using var transaction = await dbContext.Database.BeginTransactionAsync(
            cancellationToken);

        try
        {
            var entity = await LockVehicleAsync(vehicleId, cancellationToken);

            if (entity is null || !entity.EhInstitucional)
            {
                return new(InstitutionalVehicleStoreUpdateStatus.NotFound, null);
            }

            if (expectedVersionUtc is { } expected &&
                expected != (entity.DataAlteracao ?? entity.DataCriacao))
            {
                return new(InstitutionalVehicleStoreUpdateStatus.OutdatedVersion, null);
            }

            var changedFields = GetChangedFields(entity, vehicle);
            var identityChanged = entity.Placa != vehicle.Plate ||
                entity.IdentificacaoVeiculo != vehicle.Identification;
            if (identityChanged &&
                (await dbContext.RegistrosAcesso.AnyAsync(
                     access => access.VeiculoId == vehicleId, cancellationToken) ||
                 await dbContext.UsosVeiculosInstitucionais.AnyAsync(
                     usage => usage.VeiculoId == vehicleId, cancellationToken)))
            {
                return new(InstitutionalVehicleStoreUpdateStatus.ReferencedIdentity, null);
            }

            var changed = entity.AtualizarDados(
                vehicle.Plate,
                vehicle.VehicleType,
                vehicle.Identification,
                vehicle.Brand,
                vehicle.Model,
                vehicle.Color,
                vehicle.Year,
                updatedAtUtc);

            if (!changed)
            {
                return new(
                    InstitutionalVehicleStoreUpdateStatus.Success,
                    await ReadAsync(vehicleId, cancellationToken));
            }

            dbContext.Auditorias.Add(new Auditoria(
                updatedAtUtc,
                TipoAcaoAuditoria.Alteracao,
                nameof(Veiculo),
                entity.Id,
                actorUserId,
                dadosNovos: JsonSerializer.Serialize(new { changedFields }),
                detalhes: "Institutional vehicle updated."));
            await dbContext.SaveChangesAsync(cancellationToken);
            var updated = await ReadAsync(vehicleId, cancellationToken);
            await transaction.CommitAsync(cancellationToken);

            return new(InstitutionalVehicleStoreUpdateStatus.Success, updated);
        }
        catch (DbUpdateException exception)
            when (exception.InnerException is PostgresException
            {
                SqlState: PostgresErrorCodes.UniqueViolation
            })
        {
            await transaction.RollbackAsync(cancellationToken);
            return new(InstitutionalVehicleStoreUpdateStatus.Conflict, null);
        }
    }

    public async Task<InstitutionalVehicleStoreStateStatus> TrySetActiveAsync(
        int vehicleId,
        bool active,
        int actorUserId,
        DateTime updatedAtUtc,
        CancellationToken cancellationToken)
    {
        await using var transaction = await dbContext.Database.BeginTransactionAsync(
            cancellationToken);
        var entity = await LockVehicleAsync(vehicleId, cancellationToken);

        if (entity is null || !entity.EhInstitucional)
        {
            return InstitutionalVehicleStoreStateStatus.NotFound;
        }

        if (entity.Ativo == active)
        {
            return InstitutionalVehicleStoreStateStatus.Conflict;
        }

        var previousActive = entity.Ativo;
        if (active)
        {
            entity.Reativar(updatedAtUtc);
        }
        else
        {
            entity.Desativar(updatedAtUtc);
        }

        dbContext.Auditorias.Add(new Auditoria(
            updatedAtUtc,
            TipoAcaoAuditoria.Alteracao,
            nameof(Veiculo),
            entity.Id,
            actorUserId,
            dadosAnteriores: JsonSerializer.Serialize(new { active = previousActive }),
            dadosNovos: JsonSerializer.Serialize(new { active }),
            detalhes: active
                ? "Institutional vehicle reactivated."
                : "Institutional vehicle deactivated."));
        await dbContext.SaveChangesAsync(cancellationToken);
        await transaction.CommitAsync(cancellationToken);

        return InstitutionalVehicleStoreStateStatus.Success;
    }

    private Task<InstitutionalVehicleRecord> ReadAsync(
        int vehicleId,
        CancellationToken cancellationToken) =>
        Project(dbContext.Veiculos.Where(vehicle => vehicle.Id == vehicleId))
            .SingleAsync(cancellationToken);

    private IQueryable<InstitutionalVehicleRecord> Project(IQueryable<Veiculo> vehicles) =>
        vehicles
            .AsNoTracking()
            .Select(vehicle => new InstitutionalVehicleRecord(
                vehicle.Id,
                vehicle.Placa,
                vehicle.IdentificacaoVeiculo,
                vehicle.Tipo,
                vehicle.Marca,
                vehicle.Modelo,
                vehicle.Cor,
                vehicle.Ano,
                vehicle.DataCriacao,
                dbContext.UsosVeiculosInstitucionais
                    .Where(usage => usage.VeiculoId == vehicle.Id &&
                        usage.Status == StatusUsoVeiculoInstitucional.Concluido)
                    .OrderByDescending(usage => usage.DataHoraEntrada)
                    .ThenByDescending(usage => usage.Id)
                    .Select(usage => usage.QuilometragemEntrada)
                    .FirstOrDefault(),
                vehicle.DataAlteracao));

    private async Task<InstitutionalVehicleStoreRegistrationStatus> GetTransferStatusAsync(
        Veiculo vehicle, bool confirmed, CancellationToken cancellationToken)
    {
        if (vehicle.EhInstitucional && !vehicle.Ativo)
        {
            return InstitutionalVehicleStoreRegistrationStatus.InactiveFleetVehicle;
        }

        if (vehicle.EhInstitucional || !vehicle.Ativo)
        {
            return InstitutionalVehicleStoreRegistrationStatus.Conflict;
        }

        if (await dbContext.RegistrosAcesso.AnyAsync(
                access => access.VeiculoId == vehicle.Id &&
                    access.Status == StatusRegistroAcesso.Aberto,
                cancellationToken))
        {
            return InstitutionalVehicleStoreRegistrationStatus.OpenAccess;
        }

        // The registry hides fleet vehicles, so the driver could no longer be managed there.
        if (await (
                from relationship in dbContext.PessoasVeiculos
                join person in dbContext.Pessoas on relationship.PessoaId equals person.Id
                where relationship.VeiculoId == vehicle.Id &&
                    relationship.Ativo &&
                    person.CadastroCampusAtivo
                select person.Id).AnyAsync(cancellationToken))
        {
            return InstitutionalVehicleStoreRegistrationStatus.LinkedToCampusDriver;
        }

        return confirmed
            ? InstitutionalVehicleStoreRegistrationStatus.Success
            : InstitutionalVehicleStoreRegistrationStatus.TransferNotConfirmed;
    }

    private void Transfer(
        Veiculo entity, InstitutionalVehicleData informed, int actorUserId, DateTime transferredAtUtc)
    {
        // Blank fields keep what the gatehouse already recorded.
        var vehicle = informed with
        {
            Identification = informed.Identification ?? entity.IdentificacaoVeiculo,
            VehicleType = informed.VehicleType ?? entity.Tipo,
            Brand = informed.Brand ?? entity.Marca,
            Model = informed.Model ?? entity.Modelo,
            Color = informed.Color ?? entity.Cor,
            Year = informed.Year ?? entity.Ano
        };
        var changedFields = GetChangedFields(entity, vehicle);
        entity.AtualizarDados(
            vehicle.Plate,
            vehicle.VehicleType,
            vehicle.Identification,
            vehicle.Brand,
            vehicle.Model,
            vehicle.Color,
            vehicle.Year,
            transferredAtUtc);
        entity.TransferirParaFrota(transferredAtUtc);
        dbContext.Auditorias.Add(new Auditoria(
            transferredAtUtc,
            TipoAcaoAuditoria.Alteracao,
            nameof(Veiculo),
            entity.Id,
            actorUserId,
            dadosAnteriores: JsonSerializer.Serialize(new { institutional = false }),
            dadosNovos: JsonSerializer.Serialize(new { institutional = true, changedFields }),
            detalhes: "Vehicle transferred to the institutional fleet."));
    }

    private static InstitutionalVehicleRecord Map(Veiculo vehicle) =>
        new(
            vehicle.Id,
            vehicle.Placa,
            vehicle.IdentificacaoVeiculo,
            vehicle.Tipo,
            vehicle.Marca,
            vehicle.Modelo,
            vehicle.Cor,
            vehicle.Ano,
            vehicle.DataCriacao,
            UpdatedAtUtc: vehicle.DataAlteracao);

    private Task<Veiculo?> LockVehicleAsync(
        int vehicleId,
        CancellationToken cancellationToken) =>
        dbContext.Veiculos
            .FromSqlInterpolated(
                $"SELECT * FROM dbo.veiculos WHERE id = {vehicleId} FOR UPDATE")
            .SingleOrDefaultAsync(cancellationToken);

    private static IReadOnlyList<string> GetChangedFields(
        Veiculo entity,
        InstitutionalVehicleData vehicle)
    {
        var changedFields = new List<string>();
        AddIfChanged(changedFields, "plate", entity.Placa, vehicle.Plate);
        AddIfChanged(
            changedFields,
            "identification",
            entity.IdentificacaoVeiculo,
            vehicle.Identification);
        AddIfChanged(changedFields, "vehicleType", entity.Tipo, vehicle.VehicleType);
        AddIfChanged(changedFields, "brand", entity.Marca, vehicle.Brand);
        AddIfChanged(changedFields, "model", entity.Modelo, vehicle.Model);
        AddIfChanged(changedFields, "color", entity.Cor, vehicle.Color);

        if (entity.Ano != vehicle.Year)
        {
            changedFields.Add("year");
        }

        return changedFields;
    }

    private static void AddIfChanged(
        ICollection<string> changedFields,
        string field,
        string? currentValue,
        string? newValue)
    {
        if (currentValue != newValue)
        {
            changedFields.Add(field);
        }
    }
}
