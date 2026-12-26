using ControleAcessoVeiculos.Domain.Entities;
using ControleAcessoVeiculos.Domain.Enums;

namespace ControleAcessoVeiculos.Application.InstitutionalVehicleUsages;

public sealed class MileageCorrectionService(IMileageCorrectionStore store, TimeProvider timeProvider)
{
    public Task<MileageCorrectionResult> SubmitAsync(
        int usageId,
        SubmitMileageCorrectionCommand command,
        int actorId,
        CancellationToken cancellationToken)
    {
        var errors = new Dictionary<string, string[]>();
        if (usageId <= 0 || actorId <= 0)
        {
            errors["request"] = ["Identificação de viagem ou ator inválida."];
        }

        if (command.RequestKey == Guid.Empty)
        {
            errors["requestKey"] = ["Informe uma chave de requisição válida."];
        }

        if (!SolicitacaoCorrecaoQuilometragem.MotivoValido(command.Justification))
        {
            errors["justification"] = ["A justificativa deve possuir entre 10 e 500 caracteres, sem caracteres nulos."];
        }

        ValidateValues(command.Original, "original", errors);
        ValidateValues(command.Proposed, "proposed", errors);
        if (command.Original is not null && command.Proposed is not null)
        {
            if (command.Original.ReturnMileage.HasValue != command.Proposed.ReturnMileage.HasValue)
            {
                errors["proposed.returnMileage"] =
                    ["A correção não registra nem remove o retorno da viagem."];
            }
            else if (command.Proposed.ReturnMileage < command.Proposed.DepartureMileage)
            {
                errors["proposed.returnMileage"] =
                    ["A quilometragem de retorno não pode ser menor que a de saída."];
            }
            else if (command.Original == command.Proposed)
            {
                errors["proposed"] = ["A proposta deve alterar alguma quilometragem."];
            }
        }

        return errors.Count > 0
            ? Task.FromResult(new MileageCorrectionResult(MileageCorrectionStatus.Invalid, Errors: errors))
            : store.SubmitAsync(
                usageId,
                command with { Justification = command.Justification.Trim() },
                actorId,
                timeProvider.GetUtcNow().UtcDateTime,
                cancellationToken);
    }

    public Task<MileageCorrectionResult> DecideAsync(
        int requestId,
        StatusSolicitacaoCorrecao decision,
        string reason,
        int actorId,
        CancellationToken cancellationToken)
    {
        var errors = new Dictionary<string, string[]>();
        if (requestId <= 0 || actorId <= 0)
        {
            errors["request"] = ["Identificação de solicitação ou ator inválida."];
        }

        if (decision is not (StatusSolicitacaoCorrecao.Aprovada or
            StatusSolicitacaoCorrecao.Rejeitada or StatusSolicitacaoCorrecao.Cancelada))
        {
            errors["decision"] = ["Informe Approve ou Reject."];
        }

        if (!SolicitacaoCorrecaoQuilometragem.MotivoValido(reason))
        {
            errors["justification"] = ["O motivo deve possuir entre 10 e 500 caracteres, sem caracteres nulos."];
        }

        return errors.Count > 0
            ? Task.FromResult(new MileageCorrectionResult(MileageCorrectionStatus.Invalid, Errors: errors))
            : store.DecideAsync(requestId, decision, reason.Trim(), actorId,
                timeProvider.GetUtcNow().UtcDateTime, cancellationToken);
    }

    private static void ValidateValues(
        MileageCorrectionValues? values,
        string prefix,
        Dictionary<string, string[]> errors)
    {
        if (values?.DepartureMileage is not >= 0)
        {
            errors[$"{prefix}.departureMileage"] =
                ["Informe a quilometragem de saída, sem valor negativo."];
        }
        else if (values.ReturnMileage < 0)
        {
            errors[$"{prefix}.returnMileage"] = ["A quilometragem de retorno não pode ser negativa."];
        }
    }
}
