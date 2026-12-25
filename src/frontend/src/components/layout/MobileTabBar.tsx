import { NavLink, useLocation } from "react-router-dom";

import { useAuthenticatedSession } from "../../features/authentication";
import { getMobileShortcuts } from "../../routes/routeMetadata";
import { Icon } from "../ui/Icon";

/** The entry form pins its own action to the bottom of the phone. */
const routesWithPinnedAction = ["/acessos/novo"];

export function MobileTabBar() {
  const { user } = useAuthenticatedSession();
  const { pathname } = useLocation();

  if (routesWithPinnedAction.includes(pathname.replace(/\/+$/, "")))
    return null;

  return (
    <nav aria-label="Atalhos" className="mobile-tab-bar">
      {getMobileShortcuts(user.profileName).map((item) => (
        <NavLink
          className={({ isActive }) =>
            `mobile-tab ${isActive ? "mobile-tab--active" : ""}`
          }
          key={item.to}
          to={item.to}
          viewTransition
        >
          <Icon name={item.icon} size={22} />
          <span>{item.label}</span>
        </NavLink>
      ))}
    </nav>
  );
}
