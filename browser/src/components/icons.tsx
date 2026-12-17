import type { ReactNode } from "react";

function NavIcon({ children }: { children: ReactNode }) {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor"
      strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {children}
    </svg>
  );
}

export function IconOverview() {
  return <NavIcon>
    <rect x="3" y="4" width="18" height="16" rx="2" />
    <path d="M3 9h18m-10 0v11" />
  </NavIcon>;
}

export function IconAnalytics() {
  return <NavIcon><path d="M4 4v16h16M8 15l4-5 3 2 5-6" /></NavIcon>;
}

export function IconBehavior() {
  return <NavIcon>
    <path d="M5 10a7 7 0 0 1 12-4l2 2m0-4v4h-4M19 14a7 7 0 0 1-12 4l-2-2m0 4v-4h4" />
  </NavIcon>;
}

export function IconSimulator() {
  return <NavIcon>
    <path d="M9 3h6m-5 0v7l-5 8.5A1.6 1.6 0 0 0 6.4 21h11.2a1.6 1.6 0 0 0 1.4-2.5L14 10V3M8 15h8" />
  </NavIcon>;
}

export function IconTrades() {
  return <NavIcon>
    <rect x="3" y="5" width="18" height="14" rx="2" />
    <path d="M3 10h18M3 14.5h18M9 10v9" />
  </NavIcon>;
}

export function IconImport() {
  return <NavIcon><path d="M12 3v11m-4-4 4 4 4-4M4 15v4a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-4" /></NavIcon>;
}

export function IconExport() {
  return <NavIcon><path d="M12 15V3m-5 5 5-5 5 5M4 14v5a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-5" /></NavIcon>;
}

export function IconSignIn() {
  return <NavIcon><path d="M14 4h4a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-4M4 12h11m-4-4 4 4-4 4" /></NavIcon>;
}

export function IconMore() {
  return <NavIcon>
    {[5, 12, 19].map((x) => <circle key={x} cx={x} cy="12" r="1.3" fill="currentColor" />)}
  </NavIcon>;
}

export function IconClose() {
  return <NavIcon><path d="m6 6 12 12M18 6 6 18" /></NavIcon>;
}

export function IconChevron() {
  return <NavIcon><path d="m6 9 6 6 6-6" /></NavIcon>;
}

export function IconCoach() {
  return <NavIcon>
    <path d="M10 3c.8 6 2.4 8.1 8 9-5.6.9-7.2 3-8 9-.8-6-2.4-8.1-8-9 5.6-.9 7.2-3 8-9ZM19 2v6m-3-3h6" />
  </NavIcon>;
}

export function IconMotion({ paused }: { paused: boolean }) {
  return <NavIcon>
    {paused ? <path d="m7 4 12 8-12 8Z" fill="currentColor" /> : <path d="M8 5v14M16 5v14" strokeWidth="3" />}
  </NavIcon>;
}

export function IconSettings() {
  return <NavIcon>
    <path d="M4 6h8m4 0h4M4 12h3m4 0h9M4 18h11m4 0h1" />
    <circle cx="14" cy="6" r="2" /><circle cx="9" cy="12" r="2" /><circle cx="17" cy="18" r="2" />
  </NavIcon>;
}

export function IconArrow() {
  return <NavIcon><path d="M5 19 19 5M6 5h13v13" /></NavIcon>;
}
