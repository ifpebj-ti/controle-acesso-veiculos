import { useId } from "react";
import { NavLink, useNavigate } from "react-router-dom";

import { AppearanceSelector } from "../../features/appearance";
import {
  canShowPasswordChange,
  profileLabels,
  useAuthenticatedSession,
} from "../../features/authentication";
import {
  FullscreenControl,
  type FullscreenController,
} from "../../features/fullscreen";
import {
  getProfileNavigation,
  type ProfileNavigationItem,
} from "../../routes/routeMetadata";
import { Icon, type IconName } from "../ui/Icon";
import { SystemMark } from "../ui/SystemMark";
import { ApplicationVersion } from "./ApplicationFooter";

function SidebarLink({
  icon,
  label,
  onNavigate,
  to,
}: {
  icon: IconName;
  label: string;
  onNavigate?: () => void;
  to: ProfileNavigationItem["to"];
}) {
  return (
    <NavLink
      className={({ isActive }) =>
        `sidebar-link ${isActive ? "sidebar-link--active" : ""}`
      }
      onClick={onNavigate}
      to={to}
      viewTransition
    >
      <Icon name={icon} size={20} />
      <span className="sidebar-label">{label}</span>
    </NavLink>
  );
}

export function AppSidebar({
  closeMenu,
  fullscreen,
}: {
  closeMenu?: () => void;
  fullscreen: FullscreenController;
}) {
  const { logout, user } = useAuthenticatedSession();
  const navigate = useNavigate();
  const navigationId = useId();

  function handleLogout() {
    void logout();
    closeMenu?.();
    navigate("/login", { replace: true, state: null });
  }

  return (
    <div className="sidebar-content">
      <SystemMark className="sidebar-mark" />

      <nav aria-label="Navegação principal" className="sidebar-navigation">
        {getProfileNavigation(user.profileName).map((section) => {
          const titleId = `${navigationId}-${section.id}`;
          const isOverview = section.id === "overview";

          return (
            <div className="sidebar-group" key={section.id}>
              {!isOverview && (
                <p className="sidebar-group-title" id={titleId}>
                  {section.label}
                </p>
              )}
              <ul aria-labelledby={isOverview ? undefined : titleId}>
                {section.items.map((item) => (
                  <li key={item.to}>
                    <SidebarLink {...item} onNavigate={closeMenu} />
                  </li>
                ))}
              </ul>
            </div>
          );
        })}
      </nav>

      <div className="sidebar-tools">
        <AppearanceSelector className="appearance-selector--sidebar" />
        <FullscreenControl fullscreen={fullscreen} presentation="sidebar" />
      </div>

      <div className="sidebar-account">
        <div className="sidebar-label min-w-0 flex-1">
          <p className="text-sm font-semibold">
            {profileLabels[user.profileName]}
          </p>
          <p
            className="sidebar-account-email truncate text-xs"
            title={user.email}
          >
            {user.email}
          </p>
        </div>
        {canShowPasswordChange(user) && (
          <NavLink
            aria-label="Alterar senha"
            className="sidebar-icon-button"
            onClick={closeMenu}
            title="Alterar senha"
            to="/conta/senha"
          >
            <Icon name="lock" size={20} />
          </NavLink>
        )}
        <button
          aria-label="Sair"
          className="sidebar-icon-button"
          onClick={handleLogout}
          title="Sair"
          type="button"
        >
          <Icon name="log-out" size={20} />
        </button>
      </div>
      <p className="sidebar-label sidebar-institution text-xs">
        IFPE Campus Belo Jardim
      </p>
      <ApplicationVersion className="sidebar-label sidebar-institution break-all text-xs" />
    </div>
  );
}
