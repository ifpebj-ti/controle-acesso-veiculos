import { useCallback, useRef, useState, type ReactNode } from "react";

import { AccessDeniedState } from "../components/ui/AccessDeniedState";
import { ActionFeedback } from "../components/ui/ActionFeedback";
import { Button } from "../components/ui/Button";
import { ContentState } from "../components/ui/ContentState";
import { Icon } from "../components/ui/Icon";
import { PageHeader } from "../components/ui/PageHeader";
import { GoogleExportDialog } from "../features/administrative-reports/components/GoogleExportDialog";
import { GoogleExportNotice } from "../features/administrative-reports/components/GoogleExportNotice";
import { ReportExportDialog } from "../features/administrative-reports/components/ReportExportDialog";
import { ReportFilters } from "../features/administrative-reports/components/ReportFilters";
import { ReportPagination } from "../features/administrative-reports/components/ReportPagination";
import { ReportResults } from "../features/administrative-reports/components/ReportResults";
import { useAdministrativeReport } from "../features/administrative-reports/hooks/useAdministrativeReport";
import { useExportReturn } from "../features/administrative-reports/hooks/useExportReturn";
import { useGoogleExport } from "../features/administrative-reports/hooks/useGoogleExport";
import {
  isConfirmedFor,
  toReportSelection,
} from "../features/administrative-reports/model/exportConfirmation";
import { getReportExportConfirmation } from "../features/administrative-reports/services/administrativeReportsService";
import type {
  AdministrativeReportKind,
  ReportExportConfirmation,
} from "../features/administrative-reports/types";
import { useAuthenticatedSession } from "../features/authentication";
import { profileHasCapability } from "../routes/routeMetadata";
import { describeApiError } from "../services/api-errors";

export function ReportsPage() {
  const { user } = useAuthenticatedSession();
  if (
    !profileHasCapability(user.profileName, "review-administrative-reports")
  ) {
    return (
      <AccessDeniedState message="Os relatórios estão disponíveis para Administrador e Setor de Transporte." />
    );
  }
  return <ReportsAfterGoogle accountEmail={user.email} />;
}

/** Recovers the report and its filters before the first search. */
function ReportsAfterGoogle({ accountEmail }: { accountEmail: string }) {
  const { dismiss, retry, state } = useExportReturn();

  if (state.status === "loading" || state.status === "error") {
    return (
      <div>
        <ReportsHeader />
        {state.status === "loading" ? (
          <ContentState
            className="mt-5"
            title="Conferindo a confirmação do Google…"
            variant="loading"
          />
        ) : (
          <ContentState
            action={
              <>
                <Button onClick={dismiss} variant="secondary">
                  Ver relatórios
                </Button>
                <Button onClick={retry}>Tentar novamente</Button>
              </>
            }
            className="mt-5"
            description="Você voltou do Google, mas o sistema não respondeu. Nenhum arquivo foi baixado."
            title="Não foi possível conferir a confirmação"
            variant="error"
          />
        )}
      </div>
    );
  }
  return (
    <BusinessReports
      accountEmail={accountEmail}
      returned={state.status === "ready" ? state.confirmation : undefined}
    />
  );
}

function ReportsHeader({ action }: { action?: ReactNode }) {
  return (
    <PageHeader
      action={action}
      description="Consulte por período e baixe a planilha oficial em PDF."
      icon="chart"
      title="Relatórios"
    />
  );
}

function BusinessReports({
  accountEmail,
  returned,
}: {
  accountEmail: string;
  returned?: ReportExportConfirmation;
}) {
  const [restored] = useState(() =>
    toReportSelection(returned?.request ?? null),
  );
  const report = useAdministrativeReport(restored);
  const googleExport = useGoogleExport(returned, accountEmail);
  const [dialog, setDialog] = useState<"google" | "password" | null>(null);
  const [exportNotice, setExportNotice] = useState<string | null>(null);
  const [opening, setOpening] = useState(false);
  const openingRef = useRef(false);
  const exportTriggerRef = useRef<HTMLButtonElement>(null);
  const [exportTrigger, setExportTrigger] = useState<HTMLButtonElement | null>(
    null,
  );
  const closeExport = useCallback(() => setDialog(null), []);

  if (report.status === "denied") {
    return <AccessDeniedState message={report.errorMessage ?? undefined} />;
  }

  async function openExport() {
    if (openingRef.current || googleExport.downloading) return;
    const filters = report.applyPendingFilters();
    if (!filters) return;
    openingRef.current = true;
    setOpening(true);
    setExportNotice(null);
    googleExport.clearNotice();
    setExportTrigger(exportTriggerRef.current);
    try {
      // The account decides how to confirm, never the profile name.
      const confirmation = await getReportExportConfirmation();
      const selection = { filters, kind: report.kind };
      if (isConfirmedFor(confirmation, selection)) {
        googleExport.download(selection);
      } else {
        setDialog(confirmation.method);
      }
    } catch (error) {
      googleExport.showProblem(describeApiError(error).message);
    } finally {
      openingRef.current = false;
      setOpening(false);
    }
  }

  return (
    <div>
      <ReportsHeader
        action={
          <Button
            aria-busy={opening || googleExport.downloading}
            aria-disabled={opening || googleExport.downloading}
            onClick={() => void openExport()}
            ref={exportTriggerRef}
          >
            <Icon name="clipboard" size={18} /> Baixar PDF
          </Button>
        }
      />

      <GoogleExportNotice
        notice={googleExport.notice}
        onRetry={() => void openExport()}
        onDismiss={() => {
          googleExport.clearNotice();
          exportTriggerRef.current?.focus();
        }}
        onSaveAgain={googleExport.saveAgain}
      />
      <ReportKindSelector kind={report.kind} onChange={report.changeKind} />

      {exportNotice && (
        <ActionFeedback
          className="mt-5"
          floating
          focusOnChange
          message={exportNotice}
          onDismiss={() => setExportNotice(null)}
          tone="success"
        />
      )}

      <ReportFilters
        draft={report.draft}
        kind={report.kind}
        onChange={report.setDraft}
        onClear={report.clearFilters}
        onSubmit={report.applyFilters}
        validationMessage={report.validationMessage}
      />
      <ReportContent report={report} />

      {dialog === "password" && (
        <ReportExportDialog
          applied={report.applied}
          kind={report.kind}
          onClose={closeExport}
          onSuccess={() =>
            setExportNotice("O download do relatório foi iniciado.")
          }
          returnFocusTo={exportTriggerRef}
        />
      )}
      {dialog === "google" && (
        <GoogleExportDialog
          accountEmail={accountEmail}
          onClose={closeExport}
          returnFocusTo={exportTrigger}
          selection={{ filters: report.applied, kind: report.kind }}
        />
      )}
    </div>
  );
}

function ReportContent({
  report,
}: {
  report: ReturnType<typeof useAdministrativeReport>;
}) {
  if (report.status === "loading") {
    return (
      <ContentState
        className="mt-5 rounded-xl border border-line bg-surface p-5 sm:p-6"
        title="Carregando relatório"
        variant="loading"
      />
    );
  }
  if (report.status === "error") {
    return (
      <ContentState
        action={
          <Button onClick={report.retry} variant="secondary">
            Tentar novamente
          </Button>
        }
        className="mt-5 rounded-xl border border-line bg-surface p-5 sm:p-6"
        description="Os filtros e o período foram preservados."
        title={report.errorMessage ?? "O relatório está indisponível agora."}
        variant="error"
      />
    );
  }
  if (!report.page || report.page.items.length === 0) {
    return (
      <>
        <ContentState
          className="mt-5 rounded-xl border border-line bg-surface p-5 sm:p-6"
          description={`Nenhum registro entre ${report.applied.from} e ${report.applied.to}. Altere o período ou os filtros para realizar outra consulta.`}
          icon="search"
          title="Nenhum registro encontrado"
          variant="empty"
        />
        {report.page && (
          <ReportPagination onPageChange={report.goToPage} page={report.page} />
        )}
      </>
    );
  }
  return (
    <ReportResults
      kind={report.kind}
      onPageChange={report.goToPage}
      page={report.page}
    />
  );
}

function ReportKindSelector({
  kind,
  onChange,
}: {
  kind: AdministrativeReportKind;
  onChange: (kind: AdministrativeReportKind) => void;
}) {
  return (
    <nav
      aria-label="Tipo de relatório"
      className="admin-area-tabs mt-6 flex flex-wrap gap-1 rounded-xl border border-line bg-surface p-1"
    >
      <ReportKindButton
        active={kind === "movements"}
        description="Entradas, saídas, categorias e responsáveis pelos registros."
        icon="history"
        label="Movimentações gerais"
        onClick={() => onChange("movements")}
      />
      <ReportKindButton
        active={kind === "fleet"}
        description="Saídas, retornos, itinerários e quilometragem da frota."
        icon="truck"
        label="Frota institucional"
        onClick={() => onChange("fleet")}
      />
    </nav>
  );
}

function ReportKindButton({
  active,
  description,
  icon,
  label,
  onClick,
}: {
  active: boolean;
  description: string;
  icon: "history" | "truck";
  label: string;
  onClick: () => void;
}) {
  return (
    <button
      aria-describedby={`report-kind-${icon}-description`}
      aria-label={label}
      aria-pressed={active}
      className={`inline-flex min-h-11 items-center gap-2 rounded-lg px-5 text-sm font-bold transition-colors focus:outline-none focus-visible:ring-3 focus-visible:ring-brand/30 ${active ? "bg-primary text-primary-text shadow-sm" : "text-primary hover:bg-primary/5"}`}
      onClick={onClick}
      type="button"
    >
      <Icon name={icon} size={17} />
      {label}
      <span className="sr-only" id={`report-kind-${icon}-description`}>
        {description}
      </span>
    </button>
  );
}
