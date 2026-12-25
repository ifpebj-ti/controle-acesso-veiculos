import type { ReactNode } from "react";

import { Icon, type IconName } from "./Icon";

interface PageHeaderProps {
  action?: ReactNode;
  children?: ReactNode;
  description?: string;
  icon?: IconName;
  photo?: boolean;
  title: string;
}

/** The same road curve of the login separates the title from its scene. */
function HeaderScene({ icon, photo }: Pick<PageHeaderProps, "icon" | "photo">) {
  return (
    <div
      aria-hidden="true"
      className="page-header__scene"
      data-photo={photo || undefined}
    >
      {photo && <img alt="" src="/brand/campus-gatehouse.jpg" />}
      <svg focusable="false" preserveAspectRatio="none" viewBox="0 0 80 120">
        <path
          className="page-header__verge"
          d="M58 0C28 22 26 44 45 62 64 80 58 104 34 120H0V0Z"
        />
        <path
          className="page-header__ground"
          d="M48 0C18 22 17 44 36 62 55 80 48 104 24 120H0V0Z"
        />
        <path
          className="page-header__lane"
          d="M38 0C8 22 7 44 26 62 45 80 38 104 14 120"
        />
      </svg>
      {icon && <Icon className="page-header__icon" name={icon} size={56} />}
    </div>
  );
}

export function PageHeader({
  action,
  children,
  description,
  icon,
  photo,
  title,
}: PageHeaderProps) {
  return (
    <header className="page-header" data-photo={photo || undefined}>
      <div className="page-header__main">
        <h1 className="font-display text-[1.75rem] font-bold leading-tight text-text sm:text-4xl">
          {title}
        </h1>
        {description && (
          <p className="mt-1 max-w-3xl text-base leading-6 text-text-muted">
            {description}
          </p>
        )}
        {children}
        {(icon || photo) && <HeaderScene icon={icon} photo={photo} />}
      </div>
      {action && <div className="page-header__action">{action}</div>}
    </header>
  );
}
