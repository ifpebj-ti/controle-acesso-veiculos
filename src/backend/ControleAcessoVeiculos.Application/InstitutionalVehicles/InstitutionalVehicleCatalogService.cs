using ControleAcessoVeiculos.Domain.Entities;

namespace ControleAcessoVeiculos.Application.InstitutionalVehicles;

public sealed class InstitutionalVehicleCatalogService(
    IInstitutionalVehicleCatalogStore store,
    TimeProvider timeProvider)
{
    public async Task<CreateInstitutionalVehicleResult> CreateAsync(
        CreateInstitutionalVehicleCommand command,
        int actorUserId,
        CancellationToken cancellationToken = default)
    {
        ArgumentOutOfRangeException.ThrowIfNegativeOrZero(actorUserId);

        var now = timeProvider.GetUtcNow();
        var errors = Validate(command, now.Year);

        if (errors.Count > 0)
        {
            return CreateInstitutionalVehicleResult.Invalid(errors);
        }

        var vehicle = new InstitutionalVehicleData(
            NormalizePlate(command.Plate),
            NormalizeIdentification(command.Identification),
            NormalizeOptional(command.VehicleType),
            NormalizeOptional(command.Brand),
            NormalizeOptional(command.Model),
            NormalizeOptional(command.Color),
            command.Year);

        var stored = await store.TryCreateAsync(
            vehicle,
            command.ConfirmFleetTransfer,
            actorUserId,
            now.UtcDateTime,
            cancellationToken);

        return stored.Status switch
        {
            InstitutionalVehicleStoreRegistrationStatus.Success =>
                CreateInstitutionalVehicleResult.Success(stored.Vehicle!),
            InstitutionalVehicleStoreRegistrationStatus.InactiveFleetVehicle =>
                CreateInstitutionalVehicleResult.Conflict("vehicle",
                    "O veículo já está na frota, mas foi desativado. Reative o cadastro existente.",
                    ConflictCodes.FleetVehicleInactive),
            InstitutionalVehicleStoreRegistrationStatus.TransferNotConfirmed =>
                CreateInstitutionalVehicleResult.Conflict("fleetTransfer",
                    "A placa já é conhecida pela portaria. Confirme para passar o veículo para a frota.",
                    ConflictCodes.FleetTransferNotConfirmed),
            InstitutionalVehicleStoreRegistrationStatus.OpenAccess =>
                CreateInstitutionalVehicleResult.Conflict("vehicle",
                    "O veículo tem um acesso aberto no campus. Registre a saída antes de passar o veículo para a frota.",
                    ConflictCodes.VehicleHasOpenAccess),
            InstitutionalVehicleStoreRegistrationStatus.LinkedToCampusDriver =>
                CreateInstitutionalVehicleResult.Conflict("vehicle",
                    "O veículo está em um pré-cadastro ativo de condutor. Desative o pré-cadastro antes de passar o veículo para a frota.",
                    ConflictCodes.VehicleLinkedToCampusDriver),
            _ => CreateInstitutionalVehicleResult.Conflict()
        };
    }

    public Task<IReadOnlyList<InstitutionalVehicleRecord>> ListActiveAsync(
        CancellationToken cancellationToken = default) =>
        store.ListAsync(active: true, cancellationToken);

    public Task<IReadOnlyList<InstitutionalVehicleRecord>> ListInactiveAsync(
        CancellationToken cancellationToken = default) =>
        store.ListAsync(active: false, cancellationToken);

    public async Task<UpdateInstitutionalVehicleResult> UpdateAsync(
        int vehicleId,
        UpdateInstitutionalVehicleCommand command,
        int actorUserId,
        CancellationToken cancellationToken = default)
    {
        ArgumentOutOfRangeException.ThrowIfNegativeOrZero(actorUserId);
        var now = timeProvider.GetUtcNow();
        var errors = ValidateVehicleId(vehicleId);

        foreach (var error in Validate(
                     new CreateInstitutionalVehicleCommand(
                         command.Plate,
                         command.Identification,
                         command.VehicleType,
                         command.Brand,
                         command.Model,
                         command.Color,
                         command.Year),
                     now.Year))
        {
            errors[error.Key] = error.Value;
        }

        if (errors.Count > 0)
        {
            return new(UpdateInstitutionalVehicleStatus.Invalid, null, errors);
        }

        var stored = await store.TryUpdateAsync(
            vehicleId,
            Normalize(
                command.Plate,
                command.Identification,
                command.VehicleType,
                command.Brand,
                command.Model,
                command.Color,
                command.Year),
            ExpectedVersion.ToStoredPrecision(command.ExpectedVersionUtc),
            actorUserId,
            now.UtcDateTime,
            cancellationToken);

        return stored.Status switch
        {
            InstitutionalVehicleStoreUpdateStatus.Success =>
                new(UpdateInstitutionalVehicleStatus.Success, stored.Vehicle,
                    EmptyErrors()),
            InstitutionalVehicleStoreUpdateStatus.NotFound =>
                new(UpdateInstitutionalVehicleStatus.NotFound, null, EmptyErrors()),
            InstitutionalVehicleStoreUpdateStatus.ReferencedIdentity =>
                new(UpdateInstitutionalVehicleStatus.Conflict, null,
                    new Dictionary<string, string[]>
                    {
                        ["vehicle"] =
                            ["A placa e a identificação não podem ser alteradas porque o veículo possui registros vinculados. Os demais dados podem ser atualizados."]
                    },
                    ConflictCodes.FleetVehicleIdentityInUse),
            InstitutionalVehicleStoreUpdateStatus.OutdatedVersion =>
                new(UpdateInstitutionalVehicleStatus.Conflict, null,
                    new Dictionary<string, string[]>
                    {
                        ["version"] =
                            ["Outra pessoa alterou este veículo. Recarregue para ver a versão atual antes de salvar."]
                    },
                    ConflictCodes.FleetVehicleVersionChanged),
            _ => new(UpdateInstitutionalVehicleStatus.Conflict, null,
                new Dictionary<string, string[]>
                {
                    ["vehicle"] =
                        ["Já existe um veículo com a placa ou identificação informada."]
                },
                ConflictCodes.VehicleIdentityAlreadyExists)
        };
    }

    public Task<ChangeInstitutionalVehicleStateResult> DeactivateAsync(
        int vehicleId,
        int actorUserId,
        CancellationToken cancellationToken = default) =>
        ChangeStateAsync(vehicleId, active: false, actorUserId, cancellationToken);

    public Task<ChangeInstitutionalVehicleStateResult> ReactivateAsync(
        int vehicleId,
        int actorUserId,
        CancellationToken cancellationToken = default) =>
        ChangeStateAsync(vehicleId, active: true, actorUserId, cancellationToken);

    private static Dictionary<string, string[]> Validate(
        CreateInstitutionalVehicleCommand command,
        int currentYear)
    {
        var errors = new Dictionary<string, string[]>();
        var hasPlate = !string.IsNullOrWhiteSpace(command.Plate);
        var hasIdentification = !string.IsNullOrWhiteSpace(command.Identification);

        if (!hasPlate && !hasIdentification)
        {
            errors["identification"] = ["Informe a placa ou a identificação do veículo."];
        }

        if (hasPlate)
        {
            try
            {
                Veiculo.NormalizarPlaca(command.Plate!);
            }
            catch (ArgumentException)
            {
                errors["plate"] = ["Informe uma placa no formato ABC-1234 ou ABC1D23."];
            }
        }

        if (hasIdentification && command.Identification!.Trim().Length > 100)
        {
            errors["identification"] = ["A identificação deve possuir até 100 caracteres."];
        }

        ValidateOptional(command.VehicleType, 50, "vehicleType", errors);
        ValidateOptional(command.Brand, 80, "brand", errors);
        ValidateOptional(command.Model, 100, "model", errors);
        ValidateOptional(command.Color, 40, "color", errors);

        if (command.Year is <= 0 || command.Year > currentYear + 1)
        {
            errors["year"] =
                ["O ano do veículo deve ser positivo e não pode exceder o próximo ano."];
        }

        return errors;
    }

    private static void ValidateOptional(
        string? value,
        int maximumLength,
        string field,
        IDictionary<string, string[]> errors)
    {
        if (value?.Trim().Length > maximumLength)
        {
            errors[field] = [$"O campo deve possuir até {maximumLength} caracteres."];
        }
    }

    private static string? NormalizePlate(string? value) =>
        string.IsNullOrWhiteSpace(value) ? null : Veiculo.NormalizarPlaca(value);

    private static string? NormalizeIdentification(string? value) =>
        string.IsNullOrWhiteSpace(value) ? null : Veiculo.NormalizarIdentificacao(value);

    private static string? NormalizeOptional(string? value) =>
        string.IsNullOrWhiteSpace(value) ? null : value.Trim();

    private async Task<ChangeInstitutionalVehicleStateResult> ChangeStateAsync(
        int vehicleId,
        bool active,
        int actorUserId,
        CancellationToken cancellationToken)
    {
        ArgumentOutOfRangeException.ThrowIfNegativeOrZero(actorUserId);
        var errors = ValidateVehicleId(vehicleId);

        if (errors.Count > 0)
        {
            return new(ChangeInstitutionalVehicleStateStatus.Invalid, errors);
        }

        var status = await store.TrySetActiveAsync(
            vehicleId,
            active,
            actorUserId,
            timeProvider.GetUtcNow().UtcDateTime,
            cancellationToken);

        return status switch
        {
            InstitutionalVehicleStoreStateStatus.Success =>
                new(ChangeInstitutionalVehicleStateStatus.Success, EmptyErrors()),
            InstitutionalVehicleStoreStateStatus.NotFound =>
                new(ChangeInstitutionalVehicleStateStatus.NotFound, EmptyErrors()),
            _ => new(ChangeInstitutionalVehicleStateStatus.Conflict,
                new Dictionary<string, string[]>
                {
                    ["vehicle"] =
                        [active ? "O veículo já está ativo." : "O veículo já está inativo."]
                })
        };
    }

    private static InstitutionalVehicleData Normalize(
        string? plate,
        string? identification,
        string? vehicleType,
        string? brand,
        string? model,
        string? color,
        int? year) =>
        new(
            NormalizePlate(plate),
            NormalizeIdentification(identification),
            NormalizeOptional(vehicleType),
            NormalizeOptional(brand),
            NormalizeOptional(model),
            NormalizeOptional(color),
            year);

    private static Dictionary<string, string[]> ValidateVehicleId(int vehicleId) =>
        vehicleId > 0
            ? []
            : new Dictionary<string, string[]>
            {
                ["vehicleId"] = ["O identificador do veículo deve ser positivo."]
            };

    private static IReadOnlyDictionary<string, string[]> EmptyErrors() =>
        new Dictionary<string, string[]>();
}
