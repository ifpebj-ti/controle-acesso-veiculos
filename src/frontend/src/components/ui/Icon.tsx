import type { ReactNode, SVGProps } from "react";

export type IconName =
  | "alert-triangle"
  | "ambulance"
  | "arrow-right"
  | "arrow-left"
  | "bus"
  | "calendar"
  | "chart"
  | "check"
  | "car"
  | "chevron-down"
  | "clipboard"
  | "clock"
  | "dashboard"
  | "ellipsis"
  | "gate-exit"
  | "gate-open"
  | "history"
  | "id-card"
  | "key"
  | "lock"
  | "log-out"
  | "mail"
  | "maximize"
  | "menu"
  | "minibus"
  | "minimize"
  | "moon"
  | "motorcycle"
  | "package"
  | "phone"
  | "pickup"
  | "plus"
  | "refresh"
  | "search"
  | "shield"
  | "sidebar"
  | "sun"
  | "tractor"
  | "truck"
  | "trophy"
  | "user"
  | "users"
  | "van"
  | "vehicle"
  | "wrench"
  | "x";

interface IconProps extends SVGProps<SVGSVGElement> {
  name: IconName;
  size?: number;
}

const paths: Record<IconName, ReactNode> = {
  "arrow-left": <path d="M11 6l-6 6 6 6M5 12h14" />,
  chart: <path d="M4 4v16h16M8.5 16v-4M13 16V8M17.5 16v-6" />,
  check: <path d="m5 12.5 4.5 4.5L19 7.5" />,
  "gate-exit": (
    <>
      <path d="M5 20V10M2.5 20h5" />
      <circle cx="5" cy="9" r="2" />
      <path d="M6.5 7.7 17 2.5M12 12h8.5M17 8.5l3.5 3.5-3.5 3.5" />
    </>
  ),
  "gate-open": (
    <>
      <path d="M5 20V10M2.5 20h5" />
      <circle cx="5" cy="9" r="2" />
      <path d="M6.5 7.7 17 2.5M20.5 12H12m3.5-3.5L12 12l3.5 3.5" />
    </>
  ),
  "id-card": (
    <>
      <rect width="20" height="14" x="2" y="5" rx="2" />
      <circle cx="8" cy="10.5" r="2" />
      <path d="M4.8 16a3.3 3.3 0 0 1 6.4 0M14.5 10H19M14.5 14H18" />
    </>
  ),
  key: (
    <>
      <circle cx="8" cy="15.5" r="4.5" />
      <path d="m11.3 12.3 8.2-8.3M16 7.5l3 3" />
    </>
  ),
  moon: <path d="M20 14.5A8.5 8.5 0 0 1 9.5 4a8.5 8.5 0 1 0 10.5 10.5Z" />,
  sidebar: (
    <>
      <rect width="18" height="16" x="3" y="4" rx="2" />
      <path d="M9 4v16" />
    </>
  ),
  sun: (
    <>
      <circle cx="12" cy="12" r="4" />
      <path d="M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M18.7 5.3l-1.4 1.4M6.7 17.3l-1.4 1.4" />
    </>
  ),
  "alert-triangle": (
    <path d="M10.3 4.4a2 2 0 0 1 3.4 0l7.8 13.3a2 2 0 0 1-1.7 3H4.2a2 2 0 0 1-1.7-3L10.3 4.4ZM12 9v4m0 3.5h.01" />
  ),
  maximize: <path d="M8 3H3v5M16 3h5v5M21 16v5h-5M8 21H3v-5" />,
  minibus: (
    <g fill="currentColor" fillRule="evenodd" stroke="none">
      <path d="M3.500 15.500V8c0-1.400 1.100-2.500 2.500-2.500h10.300c1 0 1.900.6 2.300 1.500l1.700 4.200c.1.300.2.600.2.900v3.400c0 .6-.4 1-1 1h-.6a2.500 2.500 0 0 0-4.900 0H9.900a2.500 2.500 0 0 0-4.900 0h-.5c-.6 0-1-.4-1-1ZM5.500 7.700v3.100h3.600V7.700H5.500ZM10.500 7.700v3.100h3.600V7.700h-3.600ZM15.500 7.700v3.100h2.800l-1.200-3.100h-1.600Z" />
      <circle cx="7.450" cy="17" r="1.800" />
      <circle cx="16.450" cy="17" r="1.800" />
    </g>
  ),
  minimize: <path d="M3 8h5V3M16 3v5h5M21 16h-5v5M8 21v-5H3" />,
  ambulance: (
    <g fill="currentColor" fillRule="evenodd" stroke="none">
      <path d="M2 16V7.5C2 6.1 3.1 5 4.5 5h10.2c1 0 1.9.5 2.4 1.3l2.3 3.9 1.5.6c.7.3 1.1.9 1.1 1.7V16c0 .3-.2.5-.5.5h-1.4a2.7 2.7 0 0 0-5.3 0H9.2a2.7 2.7 0 0 0-5.3 0H2.5c-.3 0-.5-.2-.5-.5ZM13 7v3.2h4.2l-1.6-2.7c-.2-.3-.5-.5-.9-.5H13ZM6.4 6.6H8v1.6h1.6v1.6H8v1.6H6.4V9.8H4.8V8.2h1.6V6.6ZM10 2.8h3v1.3h-3V2.8Z" />
      <circle cx="6.55" cy="17" r="1.9" />
      <circle cx="17.45" cy="17" r="1.9" />
    </g>
  ),
  "arrow-right": <path d="m9 18 6-6-6-6M3 12h12" />,
  bus: (
    <g fill="currentColor" fillRule="evenodd" stroke="none">
      <path d="M2 15.5v-9C2 5.1 3.1 4 4.5 4h15C20.9 4 22 5.1 22 6.5v9c0 .6-.4 1-1 1h-.9a2.7 2.7 0 0 0-5.3 0H9.2a2.7 2.7 0 0 0-5.3 0H3c-.6 0-1-.4-1-1ZM4 6.5h3.2V10H4V6.5ZM8.6 6.5h3.2V10H8.6V6.5ZM13.2 6.5h3.2V10h-3.2V6.5ZM17.8 6.5H20V10h-2.2V6.5Z" />
      <circle cx="6.55" cy="17" r="1.9" />
      <circle cx="17.45" cy="17" r="1.9" />
    </g>
  ),
  calendar: (
    <>
      <rect width="18" height="18" x="3" y="4" rx="2" />
      <path d="M16 2v4M8 2v4M3 10h18" />
    </>
  ),
  car: (
    <g fill="currentColor" fillRule="evenodd" stroke="none">
      <path d="M2 15.5v-2.6c0-.9.6-1.6 1.5-1.8l3-.6 2.3-3.1C9.4 6.5 10.3 6 11.3 6h3.6c1 0 1.9.4 2.5 1.2l2.4 3.3 1 .3c.8.3 1.3 1 1.3 1.9v2.8c0 .6-.4 1-1 1h-.9a2.7 2.7 0 0 0-5.3 0H9.2a2.7 2.7 0 0 0-5.3 0H3c-.6 0-1-.4-1-1ZM10.4 8.2l-1.7 2.3h3.5V7.6h-.8c-.4 0-.8.2-1 .6ZM13.8 7.6v2.9h3.7l-1.6-2.2c-.3-.4-.8-.7-1.3-.7h-.8Z" />
      <circle cx="6.55" cy="17" r="1.9" />
      <circle cx="17.45" cy="17" r="1.9" />
    </g>
  ),
  "chevron-down": <path d="m6 9 6 6 6-6" />,
  clipboard: (
    <>
      <rect width="16" height="18" x="4" y="4" rx="2" />
      <path d="M9 4V2h6v2M8 10h8M8 14h5" />
    </>
  ),
  clock: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7v5l3 2" />
    </>
  ),
  dashboard: (
    <>
      <rect width="7" height="7" x="3" y="3" rx="1" />
      <rect width="7" height="7" x="14" y="3" rx="1" />
      <rect width="7" height="7" x="3" y="14" rx="1" />
      <rect width="7" height="7" x="14" y="14" rx="1" />
    </>
  ),
  ellipsis: (
    <>
      <circle cx="5" cy="12" r="1" fill="currentColor" stroke="none" />
      <circle cx="12" cy="12" r="1" fill="currentColor" stroke="none" />
      <circle cx="19" cy="12" r="1" fill="currentColor" stroke="none" />
    </>
  ),
  history: (
    <>
      <path d="M3 12a9 9 0 1 0 3-6.7L3 8" />
      <path d="M3 3v5h5M12 7v5l3 2" />
    </>
  ),
  lock: (
    <>
      <rect width="16" height="12" x="4" y="10" rx="2" />
      <path d="M8 10V7a4 4 0 0 1 8 0v3M12 15v3" />
    </>
  ),
  "log-out": (
    <>
      <path d="M10 17l5-5-5-5M15 12H3" />
      <path d="M14 3h5a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-5" />
    </>
  ),
  mail: (
    <>
      <rect width="20" height="16" x="2" y="4" rx="2" />
      <path d="m3 6 9 7 9-7" />
    </>
  ),
  menu: <path d="M4 6h16M4 12h16M4 18h16" />,
  phone: (
    <path d="M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1 1 .4 1.9.7 2.8a2 2 0 0 1-.5 2.1L8.1 9.9a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.4c.9.3 1.8.6 2.8.7A2 2 0 0 1 22 16.9Z" />
  ),
  motorcycle: (
    <>
      <circle cx="5.5" cy="15.5" r="3.2" />
      <circle cx="18.5" cy="15.5" r="3.2" />
      <path d="M14 5.5h2.4l2.1 10" />
      <path
        d="M4 9.6h5.2l1.9 1.6h6l-2.8 4.6H10c-.5-2.5-2.3-3.9-4.6-3.9L4 9.6Z"
        fill="currentColor"
      />
    </>
  ),
  package: (
    <>
      <path d="m12 2 8 4.5v11L12 22l-8-4.5v-11L12 2Z" />
      <path d="m4.5 6.7 7.5 4.2 7.5-4.2M12 11v11" />
    </>
  ),
  pickup: (
    <g fill="currentColor" fillRule="evenodd" stroke="none">
      <path d="M2 15.5v-3.7c0-.4.4-.8.8-.8H9V7.8C9 6.8 9.8 6 10.8 6h4c.9 0 1.7.4 2.2 1.1l2.3 3.4 1.4.4c.8.2 1.3.9 1.3 1.7v2.9c0 .6-.4 1-1 1h-.9a2.7 2.7 0 0 0-5.3 0H9.2a2.7 2.7 0 0 0-5.3 0H3c-.6 0-1-.4-1-1ZM11 7.8v2.8h6.2l-1.5-2.2c-.3-.4-.7-.6-1.2-.6H11Z" />
      <circle cx="6.55" cy="17" r="1.9" />
      <circle cx="17.45" cy="17" r="1.9" />
    </g>
  ),
  plus: <path d="M12 5v14M5 12h14" />,
  refresh: (
    <>
      <path d="M20 7v5h-5" />
      <path d="M19 12a7 7 0 1 0 1 5" />
    </>
  ),
  search: (
    <>
      <circle cx="11" cy="11" r="7" />
      <path d="m20 20-4-4" />
    </>
  ),
  shield: (
    <>
      <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10Z" />
      <path d="m9 12 2 2 4-4" />
    </>
  ),
  truck: (
    <g fill="currentColor" fillRule="evenodd" stroke="none">
      <path d="M2 15.5V6c0-.6.4-1 1-1h10.5c.6 0 1 .4 1 1v10.5H9.2a2.7 2.7 0 0 0-5.3 0H3c-.6 0-1-.4-1-1ZM15.5 8h2.8c.7 0 1.3.3 1.7.9l1.6 2.3c.3.4.4.8.4 1.2v3.1c0 .6-.4 1-1 1h-.9a2.7 2.7 0 0 0-4.6-1.4V8ZM17 9.6v2.2h2.9l-1.2-1.8c-.2-.3-.4-.4-.7-.4h-1Z" />
      <circle cx="6.55" cy="17" r="1.9" />
      <circle cx="17.45" cy="17" r="1.9" />
    </g>
  ),
  trophy: (
    <>
      <path d="M8 4h8v4a4 4 0 0 1-8 0V4ZM12 12v5M8 21h8M9 17h6" />
      <path d="M8 6H4v1a4 4 0 0 0 4 4M16 6h4v1a4 4 0 0 1-4 4" />
    </>
  ),
  user: (
    <>
      <circle cx="12" cy="8" r="4" />
      <path d="M4.5 21a7.5 7.5 0 0 1 15 0" />
    </>
  ),
  users: (
    <>
      <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
      <circle cx="9" cy="7" r="4" />
      <path d="M22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75" />
    </>
  ),
  van: (
    <g fill="currentColor" fillRule="evenodd" stroke="none">
      <path d="M2 16V7.5C2 6.1 3.1 5 4.5 5h10.2c1 0 1.9.5 2.4 1.3l2.3 3.9 1.5.6c.7.3 1.1.9 1.1 1.7V16c0 .3-.2.5-.5.5h-1.4a2.7 2.7 0 0 0-5.3 0H9.2a2.7 2.7 0 0 0-5.3 0H2.5c-.3 0-.5-.2-.5-.5ZM13 7v3.2h4.2l-1.6-2.7c-.2-.3-.5-.5-.9-.5H13ZM8 7h3.5v3.2H8V7Z" />
      <circle cx="6.55" cy="17" r="1.9" />
      <circle cx="17.45" cy="17" r="1.9" />
    </g>
  ),
  tractor: (
    <g fill="currentColor" fillRule="evenodd" stroke="none">
      <path d="M5 3.5h7.2c.5 0 .9.3 1 .8l1.2 4.7h5.1c.8 0 1.5.7 1.5 1.5v4a3.4 3.4 0 0 0-5.4 2.3h-2.9a5.3 5.3 0 0 0-6.7-6.3V3.5ZM7 5.5v3.8c1.7.1 3.2.7 4.3 1.7h1.4l-1.4-5.5H7Z" />
      <path d="M7.5 11.3a4.7 4.7 0 1 1 0 9.4 4.7 4.7 0 0 1 0-9.4ZM7.5 14a2 2 0 1 0 0 4 2 2 0 0 0 0-4Z" />
      <circle cx="19" cy="17.8" r="2.6" />
    </g>
  ),
  vehicle: (
    <>
      <circle cx="12" cy="12" r="8" />
      <circle cx="12" cy="12" r="2" />
      <path d="M12 4v6M5 14l5-1M19 14l-5-1" />
    </>
  ),
  wrench: (
    <path d="M14.7 6.3a4 4 0 0 0-5-5L12 3.6 9.6 6 7.3 3.7a4 4 0 0 0 5 5L4 17a2.1 2.1 0 0 0 3 3l8.3-8.3a4 4 0 0 0 5-5L18 9l-2.4-2.4L18 4.3a4 4 0 0 0-3.3 2Z" />
  ),
  x: <path d="M18 6 6 18M6 6l12 12" />,
};

export function Icon({ name, size = 20, ...props }: IconProps) {
  return (
    <svg
      aria-hidden="true"
      fill="none"
      height={size}
      viewBox="0 0 24 24"
      width={size}
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
      strokeWidth="1.8"
      {...props}
    >
      {paths[name]}
    </svg>
  );
}
