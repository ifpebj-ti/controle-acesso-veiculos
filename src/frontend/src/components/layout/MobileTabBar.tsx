import { NavLink, useLocation } from "react-router-dom";

import { useAuthenticatedSession } from "../../features/authentication";
import { getMobileShortcuts } from "../../routes/routeMetadata";
import { Icon } from "../ui/Icon";

/**
 * Below the thumbs on a phone, inside the top bar on a tablet. The entry form
 * and the paper sheet pin their action to the bottom of the phone, so the bar
 * gives way there.
 */
const routesWithPinnedAction = [
  "/acessos/novo",
  "/contingencia/transcricoes/nova",
];

export function MobileTabBar() {
  const { user } = useAuthenticatedSession();
  const { pathname } = useLocation();

  const pinned = routesWithPinnedAction.includes(pathname.replace(/\/+$/, ""));

  return (
    <nav
      aria-label="Atalhos"
      className="mobile-tab-bar"
      data-pinned-action={pinned || undefined}
    >
      {getMobileShortcuts(user.profileName).map((item) => (
        <NavLink
          className={({ isActive }) =>
            `mobile-tab ${isActive ? "mobile-tab--active" : ""}`
          }
          key={item.to}
          to={item.to}
        >
          <Icon name={item.icon} size={22} />
          <span>{item.label}</span>
        </NavLink>
      ))}
    </nav>
  );
}
