import { ChoiceGroup } from "../../../components/ui/ChoiceGroup";
import {
  exitDeadlineMinutes,
  type ExitDeadlineOption,
} from "../model/exitDeadline";

interface EntryExitDeadlineFieldsetProps {
  onSelect: (option: ExitDeadlineOption) => void;
  /** Nobody chose the value yet, so it still follows the rest of the form. */
  suggested: boolean;
  value: ExitDeadlineOption;
}

const choices = (Object.keys(exitDeadlineMinutes) as ExitDeadlineOption[]).map(
  (value) => ({ value }),
);

export function EntryExitDeadlineFieldset({
  onSelect,
  suggested,
  value,
}: EntryExitDeadlineFieldsetProps) {
  const hasDeadline = exitDeadlineMinutes[value] !== null;
  const describedBy = hasDeadline ? "exitDeadline-hint" : undefined;

  return (
    <fieldset aria-describedby={describedBy} className="col-span-full">
      <legend className="field-label" id="exitDeadline-label">
        Só vai deixar ou buscar alguém?{" "}
        <span className="font-normal text-text-muted">(opcional)</span>
      </legend>
      <ChoiceGroup
        describedBy={describedBy}
        labelledBy="exitDeadline-label"
        onSelect={(option) => {
          if (option) onSelect(option);
        }}
        options={choices}
        value={value}
      />
      {hasDeadline && (
        <p className="mt-1.5 text-sm text-text-muted" id="exitDeadline-hint">
          {suggested && "Tempo sugerido, troque se precisar. "}A portaria recebe
          um aviso se o veículo não sair até lá.
        </p>
      )}
    </fieldset>
  );
}
