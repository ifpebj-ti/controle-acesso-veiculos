import { type MouseEvent, useEffect, useId, useRef, useState } from "react";
import { Outlet, useLocation, useNavigate } from "react-router-dom";
import { CorrectionReviewScope } from "../../features/access-corrections/CorrectionReviewScope";

import { useAuthenticatedSession } from "../../features/authentication";
import { AppearanceSelector } from "../../features/appearance";
import { MotorcycleTaxiMonitor } from "../../features/access-records/components/MotorcycleTaxiAlert";
import { monitorsMotorcycleTaxis } from "../../features/access-records/model/motorcycleTaxiMonitoring";
import {
  FullscreenInvitation,
  FullscreenControl,
  FullscreenShortcut,
  useFullscreen,
  type FullscreenController,
} from "../../features/fullscreen";
import { Brand } from "../ui/Brand";
import { Button } from "../ui/Button";
import { Icon } from "../ui/Icon";
import { SystemMark } from "../ui/SystemMark";
import { AppSidebar } from "./AppSidebar";
import { MobileTabBar } from "./MobileTabBar";

function StandardAppLayout({
  fullscreen,
}: {
  fullscreen: FullscreenController;
}) {
  const { sessionNotice, user } = useAuthenticatedSession();
  const { pathname } = useLocation();
  const [menuOpen, setMenuOpen] = useState(false);
  const [desktopMenuExpanded, setDesktopMenuExpanded] = useState(true);
  const menuDialogRef = useRef<HTMLElement>(null);
  const menuTriggerRef = useRef<HTMLButtonElement>(null);
  const menuCloseRef = useRef<HTMLButtonElement>(null);

  function skipToPageContent(event: MouseEvent<HTMLAnchorElement>) {
    const pageHeading = document.querySelector<HTMLElement>(
      "#conteudo-principal h1",
    );

    if (!pageHeading) return;

    event.preventDefault();
    pageHeading.tabIndex = -1;
    pageHeading.dataset.routeFocusTarget = "";
    pageHeading.focus();
  }

  useEffect(() => {
    if (!menuOpen) return;

    const previouslyFocusedElement = document.activeElement;
    const menuTrigger = menuTriggerRef.current;
    menuCloseRef.current?.focus();

    function closeOnEscape(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setMenuOpen(false);
        return;
      }

      if (event.key !== "Tab") return;

      const focusableElements =
        menuDialogRef.current?.querySelectorAll<HTMLElement>(
          'a[href], button:not([disabled]), [tabindex]:not([tabindex="-1"])',
        );

      if (!focusableElements?.length) return;

      const firstElement = focusableElements[0];
      const lastElement = focusableElements[focusableElements.length - 1];

      if (event.shiftKey && document.activeElement === firstElement) {
        event.preventDefault();
        lastElement.focus();
      } else if (!event.shiftKey && document.activeElement === lastElement) {
        event.preventDefault();
        firstElement.focus();
      }
    }

    window.addEventListener("keydown", closeOnEscape);
    return () => {
      window.removeEventListener("keydown", closeOnEscape);

      if (previouslyFocusedElement instanceof HTMLElement) {
        previouslyFocusedElement.focus();
      } else {
        menuTrigger?.focus();
      }
    };
  }, [menuOpen]);

  return (
    <div className="authenticated-navigation-layout min-h-svh bg-background text-text">
      <a
        className="ui-button ui-button--primary fixed left-4 top-3 z-50 -translate-y-24 focus:translate-y-0"
        href="#conteudo-principal"
        onClick={skipToPageContent}
      >
        Ir para o conteúdo
      </a>

      <aside
        className="app-sidebar fixed inset-y-0 left-0 z-30 hidden xl:block"
        data-collapsed={!desktopMenuExpanded || undefined}
        id="menu-lateral-desktop"
      >
        <button
          aria-controls="menu-lateral-desktop"
          aria-expanded={desktopMenuExpanded}
          aria-label={
            desktopMenuExpanded
              ? "Recolher menu lateral"
              : "Expandir menu lateral"
          }
          className="sidebar-toggle"
          onClick={() => setDesktopMenuExpanded((expanded) => !expanded)}
          title={desktopMenuExpanded ? "Recolher menu" : "Expandir menu"}
          type="button"
        >
          <Icon name="sidebar" size={20} />
        </button>
        <AppSidebar fullscreen={fullscreen} />
      </aside>

      <header className="app-topbar sticky top-0 z-20 flex min-h-16 items-center justify-between gap-3 px-4 xl:hidden">
        <SystemMark size="compact" />
        <div className="flex shrink-0">
          <FullscreenControl
            fullscreen={fullscreen}
            presentation="icon"
            showError={!menuOpen}
          />
          <button
            aria-expanded={menuOpen}
            aria-label="Abrir menu"
            className="sidebar-icon-button"
            onClick={() => setMenuOpen(true)}
            ref={menuTriggerRef}
            type="button"
          >
            <Icon name="menu" size={24} />
          </button>
        </div>
      </header>

      <MobileTabBar />

      {menuOpen && (
        <div className="fixed inset-0 z-40 xl:hidden">
          <button
            aria-hidden="true"
            aria-label="Fechar menu"
            className="absolute inset-0 bg-overlay"
            onClick={() => setMenuOpen(false)}
            tabIndex={-1}
            type="button"
          />
          <aside
            aria-label="Menu principal"
            aria-modal="true"
            className="app-sidebar app-sidebar--drawer absolute inset-y-0 right-0 w-[min(90vw,20rem)]"
            ref={menuDialogRef}
            role="dialog"
          >
            <button
              aria-label="Recolher menu"
              className="sidebar-toggle"
              onClick={() => setMenuOpen(false)}
              ref={menuCloseRef}
              type="button"
            >
              <Icon name="x" size={22} />
            </button>
            <AppSidebar
              fullscreen={fullscreen}
              closeMenu={() => setMenuOpen(false)}
            />
          </aside>
        </div>
      )}

      <main
        className={`app-main min-h-svh min-w-0 max-w-full bg-background pb-28 md:pb-12 ${desktopMenuExpanded ? "xl:pl-64" : "xl:pl-20"}`}
        id="conteudo-principal"
        tabIndex={-1}
      >
        <div className="mx-auto min-w-0 w-full max-w-[94rem] px-4 py-6 sm:px-6 lg:px-9 lg:py-8">
          {sessionNotice === "renewal-unavailable" && (
            <div
              aria-atomic="true"
              className="mb-5 rounded-xl border border-warning-border bg-warning-surface px-4 py-3 text-sm font-semibold text-warning-text"
              role="alert"
            >
              Não foi possível renovar a sessão agora. Seus dados foram
              mantidos; verifique a conexão antes de continuar.
            </div>
          )}
          {monitorsMotorcycleTaxis(user.profileName) &&
            pathname.replace(/\/+$/, "") !== "/acessos/abertos" && (
              <MotorcycleTaxiMonitor key={user.id} />
            )}
          <FullscreenInvitation
            fullscreen={fullscreen}
            blocked={menuOpen || !!sessionNotice}
          />
          <Outlet />
        </div>
      </main>
    </div>
  );
}

function MandatoryPasswordChangeLayout() {
  const { logout, sessionNotice } = useAuthenticatedSession();
  const navigate = useNavigate();
  const [appearanceOpen, setAppearanceOpen] = useState(false);
  const appearanceTrigger = useRef<HTMLButtonElement>(null);
  const appearancePanelId = useId();

  function handleLogout() {
    void logout();
    navigate("/login", { replace: true, state: null });
  }

  return (
    <div className="min-h-svh bg-background text-text">
      <header className="border-b border-line bg-surface px-4 py-4 sm:px-6">
        <div className="mx-auto w-full max-w-5xl">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <Brand className="min-w-0 max-w-[17rem] flex-1 basis-40" />
            <div className="flex items-center gap-2">
              <Button
                aria-controls={appearancePanelId}
                aria-expanded={appearanceOpen}
                onClick={() => setAppearanceOpen((open) => !open)}
                ref={appearanceTrigger}
                variant="secondary"
              >
                Aparência
                <Icon
                  className={appearanceOpen ? "rotate-180" : ""}
                  name="chevron-down"
                  size={17}
                />
              </Button>
              <Button
                className="shrink-0"
                variant="secondary"
                onClick={handleLogout}
                type="button"
              >
                <Icon name="log-out" size={19} />
                Sair
              </Button>
            </div>
          </div>
          <div
            hidden={!appearanceOpen}
            id={appearancePanelId}
            onKeyDown={(event) => {
              if (event.key === "Escape") {
                event.preventDefault();
                setAppearanceOpen(false);
                appearanceTrigger.current?.focus();
              }
            }}
          >
            <AppearanceSelector className="ml-auto mt-3 w-full max-w-sm" />
          </div>
        </div>
      </header>

      <main
        className="mx-auto min-h-[calc(100svh-5rem)] w-full max-w-5xl px-4 pb-24 pt-6 sm:px-6 lg:pt-10"
        id="conteudo-principal"
        tabIndex={-1}
      >
        {sessionNotice === "renewal-unavailable" && (
          <div
            aria-atomic="true"
            className="mb-5 rounded-xl border border-warning-border bg-warning-surface px-4 py-3 text-sm font-semibold text-warning-text"
            role="alert"
          >
            Não foi possível renovar a sessão agora. Verifique a conexão antes
            de trocar sua senha.
          </div>
        )}
        <Outlet />
      </main>
    </div>
  );
}

export function AppLayout() {
  const { user } = useAuthenticatedSession();
  const fullscreen = useFullscreen();

  return (
    <CorrectionReviewScope key={user.id}>
      {user.requiresPasswordChange ? (
        <>
          <MandatoryPasswordChangeLayout />
          <FullscreenShortcut fullscreen={fullscreen} />
        </>
      ) : (
        <StandardAppLayout fullscreen={fullscreen} />
      )}
    </CorrectionReviewScope>
  );
}
