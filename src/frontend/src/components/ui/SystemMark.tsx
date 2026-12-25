import { systemDescription, systemName } from "../../routes/routeMetadata";

/** The stroke of the "A" is the gatehouse barrier going up. */
export function SystemMark({
  className = "",
  size = "default",
}: {
  className?: string;
  size?: "compact" | "default" | "large";
}) {
  return (
    <div className={`system-mark ${className}`} data-size={size}>
      <span className="system-mark__logo">
        <span className="sr-only">{systemName}</span>
        <svg aria-hidden="true" focusable="false" viewBox="0 0 142 48">
          <path
            d="M0 0h20a24 24 0 0 1 0 48H0Zm11.500 11v26H20a13 13 0 0 0 0-26Z"
            fill="currentColor"
            fillRule="evenodd"
          />
          <path
            d="M46 48 66 0h12l20 48H85.500L72 14.500 58.500 48Z"
            fill="currentColor"
          />
          <path d="M88 0h54v11h-21v37h-11.500V11H92.600Z" fill="currentColor" />
          <path className="system-mark__barrier" d="M65 44 82 34" />
        </svg>
      </span>
      <span className="system-mark__name">{systemDescription}</span>
    </div>
  );
}
