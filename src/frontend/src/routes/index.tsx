import { Navigate, createBrowserRouter } from "react-router-dom";

import { AppLayout } from "../components/layout/AppLayout";
import { LoginPage } from "../pages/LoginPage";
import { NotFoundPage } from "../pages/NotFoundPage";
import {
  ApplicationFailurePage,
  ScreenFailurePage,
} from "../pages/ScreenFailurePage";
import { ProfileRoute } from "./ProfileRoute";
import { ProtectedRoute } from "./ProtectedRoute";
import { RouteTransitionManager } from "./RouteTransitionManager";

const loadCampusDriversPage = () =>
  import("../pages/CampusDriversPage").then(({ CampusDriversPage }) => ({
    Component: CampusDriversPage,
  }));

const loadAuditPage = () =>
  import("../pages/AuditPage").then(({ AuditPage }) => ({
    Component: AuditPage,
  }));
const loadAdminPage = () =>
  import("../pages/AdminPage").then(({ AdminPage }) => ({
    Component: AdminPage,
  }));
const loadDashboardPage = () =>
  import("../pages/DashboardPage").then(({ DashboardPage }) => ({
    Component: DashboardPage,
  }));
const loadEventsPage = () =>
  import("../pages/EventsPage").then(({ EventsPage }) => ({
    Component: EventsPage,
  }));
const loadFleetPage = () =>
  import("../pages/FleetPage").then(({ FleetPage }) => ({
    Component: FleetPage,
  }));
const loadHistoryPage = () =>
  import("../pages/HistoryPage").then(({ HistoryPage }) => ({
    Component: HistoryPage,
  }));
const loadInstitutionalDriversPage = () =>
  import("../pages/InstitutionalDriversPage").then(
    ({ InstitutionalDriversPage }) => ({
      Component: InstitutionalDriversPage,
    }),
  );
const loadInstitutionalUsagesPage = () =>
  import("../pages/InstitutionalUsagesPage").then(
    ({ InstitutionalUsagesPage }) => ({
      Component: InstitutionalUsagesPage,
    }),
  );
const loadNewAccessPage = () =>
  import("../pages/NewAccessPage").then(({ NewAccessPage }) => ({
    Component: NewAccessPage,
  }));
const loadOpenAccessPage = () =>
  import("../pages/OpenAccessPage").then(({ OpenAccessPage }) => ({
    Component: OpenAccessPage,
  }));
const loadPaperImportsPage = () =>
  import("../pages/PaperImportsPage").then(({ PaperImportsPage }) => ({
    Component: PaperImportsPage,
  }));
const loadPaperTranscriptionPage = () =>
  import("../pages/PaperTranscriptionPage").then(
    ({ PaperTranscriptionPage }) => ({ Component: PaperTranscriptionPage }),
  );
const loadPasswordChangePage = () =>
  import("../pages/PasswordChangePage").then(({ PasswordChangePage }) => ({
    Component: PasswordChangePage,
  }));
const loadReportsPage = () =>
  import("../pages/ReportsPage").then(({ ReportsPage }) => ({
    Component: ReportsPage,
  }));

export const router = createBrowserRouter([
  {
    element: <RouteTransitionManager />,
    errorElement: <ApplicationFailurePage />,
    children: [
      {
        path: "/",
        element: <Navigate replace to="/login" />,
      },
      {
        path: "/login",
        element: <LoginPage />,
      },
      {
        element: <ProtectedRoute />,
        children: [
          {
            element: <AppLayout />,
            children: [
              {
                element: <ProfileRoute />,
                children: [
                  {
                    // Below the layout: the menu and the exit deadline notice stay.
                    errorElement: <ScreenFailurePage />,
                    children: [
                      { path: "/visao-geral", lazy: loadDashboardPage },
                      { path: "/conta/senha", lazy: loadPasswordChangePage },
                      { path: "/acessos/novo", lazy: loadNewAccessPage },
                      { path: "/acessos/abertos", lazy: loadOpenAccessPage },
                      { path: "/acessos/historico", lazy: loadHistoryPage },
                      {
                        path: "/utilizacoes-institucionais",
                        lazy: loadInstitutionalUsagesPage,
                      },
                      {
                        path: "/contingencia/transcricoes",
                        lazy: loadPaperImportsPage,
                      },
                      {
                        path: "/contingencia/transcricoes/nova",
                        lazy: loadPaperTranscriptionPage,
                      },
                      { path: "/frota", lazy: loadFleetPage },
                      {
                        path: "/motoristas-institucionais",
                        lazy: loadInstitutionalDriversPage,
                      },
                      { path: "/eventos", lazy: loadEventsPage },
                      {
                        path: "/condutores-vinculados",
                        lazy: loadCampusDriversPage,
                      },
                      { path: "/administracao", lazy: loadAdminPage },
                      { path: "/auditoria", lazy: loadAuditPage },
                      { path: "/relatorios", lazy: loadReportsPage },
                    ],
                  },
                ],
              },
            ],
          },
        ],
      },
      {
        path: "*",
        element: <NotFoundPage />,
      },
    ],
  },
]);
