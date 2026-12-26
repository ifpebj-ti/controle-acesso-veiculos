import { ActionFeedback } from "../../../components/ui/ActionFeedback";
import { Button } from "../../../components/ui/Button";
import type { GoogleExportNotice as Notice } from "../hooks/useGoogleExport";
import { describeReportSelection } from "../model/exportConfirmation";

export function GoogleExportNotice({
  notice,
  onRetry,
  onDismiss,
  onSaveAgain,
}: {
  notice: Notice | null;
  onRetry: () => void;
  onDismiss: () => void;
  onSaveAgain: () => void;
}) {
  if (!notice) return null;

  if (notice.kind === "downloading") {
    const { name, period } = describeReportSelection(notice.selection);
    return (
      <ActionFeedback
        className="mt-5"
        focusOnChange
        message={`Conta confirmada. Preparando o PDF de ${name}, ${period}…`}
        tone="info"
      />
    );
  }

  if (notice.kind === "done") {
    return (
      <ActionFeedback
        action={
          <>
            <p className="text-sm leading-6">
              Procure na pasta Downloads. Se não aparecer, baixe de novo sem
              confirmar outra vez.
            </p>
            <Button className="mt-2" onClick={onSaveAgain} variant="secondary">
              Baixar de novo
            </Button>
          </>
        }
        className="mt-5"
        focusOnChange
        message={`Download iniciado: ${notice.report.fileName}`}
        onDismiss={onDismiss}
        tone="success"
      />
    );
  }

  const { problem } = notice;
  return (
    <ActionFeedback
      action={
        problem.canRetry && (
          <Button onClick={onRetry} variant="secondary">
            Tentar de novo
          </Button>
        )
      }
      className="mt-5"
      focusOnChange
      message={problem.message}
      onDismiss={onDismiss}
      tone={problem.tone}
    />
  );
}
