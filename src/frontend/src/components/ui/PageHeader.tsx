import type { ReactNode } from "react";

interface PageHeaderProps {
  title: string;
  description?: string;
  action?: ReactNode;
}

export function PageHeader({ action, description, title }: PageHeaderProps) {
  return (
    <header className="flex min-w-0 flex-col gap-4 sm:flex-row sm:flex-wrap sm:items-end sm:justify-between">
      <div className="min-w-0 flex-1 break-words">
        <h1 className="text-2xl font-bold leading-tight text-text sm:text-3xl">
          {title}
        </h1>
        {description && (
          <p className="mt-1 max-w-3xl text-base leading-6 text-text-muted">
            {description}
          </p>
        )}
      </div>
      {action && (
        <div className="flex max-w-full flex-wrap gap-3">{action}</div>
      )}
    </header>
  );
}
