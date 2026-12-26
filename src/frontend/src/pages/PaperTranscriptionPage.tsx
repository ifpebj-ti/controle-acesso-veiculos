import { Link, useSearchParams } from "react-router-dom";

import { Button } from "../components/ui/Button";
import { ContentState } from "../components/ui/ContentState";
import { PageHeader } from "../components/ui/PageHeader";
import { useAuthenticatedSession } from "../features/authentication";
import { PaperTranscriptionForm } from "../features/paper-reconciliation/PaperTranscriptionForm";
import { usePaperIncidents } from "../features/paper-reconciliation/usePaperIncidents";
import { profileHasCapability } from "../routes/routeMetadata";

export function PaperTranscriptionPage() {
  const { user } = useAuthenticatedSession();
  return <PaperTranscription key={`${user.id}:${user.profileName}`} />;
}

function PaperTranscription() {
  const { user } = useAuthenticatedSession();
  const [search] = useSearchParams();
  const { recordLine, reload, result } = usePaperIncidents();
  const manager = profileHasCapability(
    user.profileName,
    "manage-paper-records",
  );

  return (
    <div>
      <PageHeader
        icon="clipboard"
        title="Digitar folha"
        description="Copie uma linha do papel por vez, com os horários que estão escritos."
      />
      {result.status === "loading" ? (
        <ContentState
          className="mt-4"
          title="Buscando as folhas"
          variant="loading"
        />
      ) : result.status === "error" ? (
        <ContentState
          action={
            <Button onClick={reload} variant="secondary">
              Tentar de novo
            </Button>
          }
          className="mt-4"
          description="Guarde a folha até conseguir digitar."
          title={result.message}
          variant="error"
        />
      ) : result.incidents.length === 0 ? (
        <ContentState
          action={
            manager ? (
              <Link
                className="ui-button ui-button--primary"
                to="/contingencia/transcricoes"
              >
                Cadastrar folha
              </Link>
            ) : (
              <Button onClick={reload} variant="secondary">
                Buscar de novo
              </Button>
            )
          }
          className="mt-4"
          description={
            manager
              ? "Informe o período em que o sistema ficou fora do ar."
              : "O Transporte ou o Administrador precisa cadastrar a folha antes. Guarde o papel."
          }
          title="Nenhuma folha cadastrada"
          variant="empty"
        />
      ) : (
        <PaperTranscriptionForm
          incidents={result.incidents}
          onSaved={recordLine}
          requestedIncidentId={search.get("folha")}
          userId={user.id}
        />
      )}
    </div>
  );
}
