import type { ReactNode } from "react";

interface SectionHeaderProps {
  className?: string;
  description?: string;
  meta?: ReactNode;
  title: string;
  titleId?: string;
}

export function SectionHeader({
  className = "",
  description,
  meta,
  title,
  titleId,
}: SectionHeaderProps) {
  return (
    <div className={`section-header ${className}`}>
      <h2
        className="section-header__title break-words text-2xl font-bold leading-tight"
        id={titleId}
      >
        {title}
      </h2>
      {description && (
        <p className="section-header__description mt-1 max-w-3xl text-sm leading-6">
          {description}
        </p>
      )}
      {meta && (
        <div className="section-header__description mt-2 text-sm">{meta}</div>
      )}
    </div>
  );
}
