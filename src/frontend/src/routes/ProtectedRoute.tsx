import { useState } from "react";
import { Navigate, Outlet, useLocation } from "react-router-dom";

import { useSession } from "../features/authentication";
import { SessionLoadingState } from "../components/ui/SessionLoadingState";

export function ProtectedRoute() {
  const location = useLocation();
  const { sessionEndReason, status, user } = useSession();
  const [signedIn, setSignedIn] = useState(false);
  if (user && !signedIn) setSignedIn(true);

  if (status === "authenticating" || status === "restoring") {
    return <SessionLoadingState title="Validando sua sessão…" />;
  }

  if (!user) {
    // Only who chose to leave ends a session without a reason. The next person
    // starts from the overview, not from the screen of who left.
    const leftByChoice = signedIn && sessionEndReason === null;
    // The state of the screen can carry a plate and stays out of the login.
    return (
      <Navigate
        replace
        state={leftByChoice ? null : { from: { ...location, state: null } }}
        to="/login"
      />
    );
  }

  if (
    user.requiresPasswordChange &&
    location.pathname.replace(/\/+$/, "") !== "/conta/senha"
  ) {
    return <Navigate replace to="/conta/senha" />;
  }

  return <Outlet />;
}
