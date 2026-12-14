export type Route =
  | "dashboard"
  | "analytics"
  | "behavior"
  | "simulator"
  | "trades"
  | "import"
  | "settings"
  | "privacy"
  | "missing";

export const ROUTE_LABELS: Record<Route, string> = {
  dashboard: "Dashboard",
  analytics: "Analytics",
  behavior: "Behavior",
  simulator: "Simulator",
  trades: "Trades",
  import: "Import",
  settings: "Settings",
  privacy: "Privacy",
  missing: "Page not found",
};

export function routeFromPath(path: string): Route {
  const name = path.replace(/^\//, "").replace(/\/$/, "") || "dashboard";
  return Object.hasOwn(ROUTE_LABELS, name) ? name as Route : "missing";
}
