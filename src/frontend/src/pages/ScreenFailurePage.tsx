import { useEffect, useRef } from "react";
import { useLocation } from "react-router-dom";

import { Brand } from "../components/ui/Brand";
import { Button } from "../components/ui/Button";
import { Card } from "../components/ui/Card";
import { ExitDeadlineMonitor } from "../features/access-records/components/ExitDeadlineAlert";
import { monitorsExitDeadlines } from "../features/access-records/model/exitDeadline";
import { useAuthenticatedSession } from "../features/authentication";
import { systemName } from "../routes/routeMetadata";

const title = "Não foi possível mostrar esta tela";

/**
 * Replaces a screen that did not load or failed while drawing. The router keeps
 * the failed file, so only a reload asks for it again. The person decides when:
 * an automatic reload could repeat forever and would erase what was typed.
 */
function ScreenFailure() {
  const { key } = useLocation();
  const headingRef = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    let previousTitle: string | null = null;
    // After RouteTransitionManager, which names the page that should be here.
    const timeout = window.setTimeout(() => {
      previousTitle = document.title;
      document.title = `${title} | ${systemName}`;
      // An exit confirmation or the open menu keeps the focus.
      if (!document.activeElement?.closest('[aria-modal="true"]')) {
        headingRef.current?.focus();
      }
    });

    return () => {
      window.clearTimeout(timeout);
      if (previousTitle !== null) document.title = previousTitle;
    };
    // Another screen can fail while this message is still here.
  }, [key]);

  return (
    <Card className="text-center" role="alert" tone="danger">
      <h1
        className="font-display text-2xl font-bold"
        data-route-focus-target=""
        ref={headingRef}
        tabIndex={-1}
      >
        {title}
      </h1>
      <p className="mx-auto mt-2 max-w-2xl text-base leading-7">
        Confira a conexão e recarregue a página. Se você estava gravando algo,
        veja se já foi registrado antes de repetir.
      </p>
      <Button className="mt-5" onClick={() => window.location.reload()}>
        Recarregar a página
      </Button>
    </Card>
  );
}

/**
 * Inside the layout, which warns about exit deadlines on every screen but the
 * open accesses, where the page does it. Without that page, the warning is here.
 */
export function ScreenFailurePage() {
  const { user } = useAuthenticatedSession();
  const { pathname } = useLocation();

  return (
    <>
      {monitorsExitDeadlines(user.profileName) &&
        pathname.replace(/\/+$/, "") === "/acessos/abertos" && (
          <ExitDeadlineMonitor key={user.id} />
        )}
      <ScreenFailure />
    </>
  );
}

/** The same message when the menu itself is not available. */
export function ApplicationFailurePage() {
  return (
    <main className="grid min-h-svh place-items-center bg-background px-4 py-10 text-text">
      <div className="w-full max-w-lg">
        <Brand className="mx-auto mb-8 w-fit max-w-xs" />
        <ScreenFailure />
      </div>
    </main>
  );
}
