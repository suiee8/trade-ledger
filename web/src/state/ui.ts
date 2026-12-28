import { create } from "zustand";

import { migrateLegacyStorage } from "../lib/storageMigration";
import { routeFromPath, type Route } from "../routes";

migrateLegacyStorage();

const COLOR_BLIND_KEY = "ledger.colorBlind";
const COLUMNS_KEY = "ledger.columns";
const COACH_WIDTH_KEY = "ledger.coachWidth";

export const COACH_MIN_WIDTH = 360;
export const COACH_DEFAULT_WIDTH = 460;

/** Keep the drawer wide enough to read and narrow enough to leave room for the screen. */
export function clampCoachWidth(width: number, viewport: number): number {
  const max = Math.max(COACH_MIN_WIDTH, Math.min(900, viewport - 160));
  return Math.round(Math.min(max, Math.max(COACH_MIN_WIDTH, width)));
}

function readCoachWidth(): number {
  try {
    const raw = Number(window.localStorage.getItem(COACH_WIDTH_KEY));
    return Number.isFinite(raw) && raw > 0 ? raw : COACH_DEFAULT_WIDTH;
  } catch {
    return COACH_DEFAULT_WIDTH;
  }
}

export const TRADE_COLUMNS = [
  "exit_time",
  "symbol",
  "side",
  "setup",
  "qty",
  "net_pnl_base",
  "r_multiple",
  "holding_seconds",
  "notes",
  "tags",
  "emotion",
  "confidence",
] as const;

export type TradeColumn = (typeof TRADE_COLUMNS)[number];
export type EditableField = "notes" | "tags" | "emotion" | "confidence";

export interface UndoEntry {
  tradeKey: string;
  field: EditableField;
  previous: string | null;
}

function readColorBlind(): boolean {
  try {
    return window.localStorage.getItem(COLOR_BLIND_KEY) === "true";
  } catch {
    return false;
  }
}

export const defaultColumns: TradeColumn[] = [
  "exit_time", "symbol", "side", "setup", "net_pnl_base", "r_multiple", "holding_seconds",
];

function readColumns(): TradeColumn[] {
  try {
    const raw = window.localStorage.getItem(COLUMNS_KEY);
    if (!raw) return [...defaultColumns];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [...defaultColumns];
    const allowed = new Set<string>(TRADE_COLUMNS);
    const chosen = parsed.filter((item): item is TradeColumn => typeof item === "string" && allowed.has(item));
    return chosen.length > 0 ? chosen : [...defaultColumns];
  } catch {
    return [...defaultColumns];
  }
}

export function applyColorBlind(enabled: boolean): void {
  document.documentElement.dataset.cb = enabled ? "true" : "false";
}

/** Trades scoped to a chart, finding, or imported file until cleared. */
export interface TradeSelection {
  id: string;
  count: number;
  label: string;
  source?: "import";
}

interface UiStore {
  route: Route;
  colorBlind: boolean;
  columns: TradeColumn[];
  selectedTradeKey: string | null;
  undo: UndoEntry | null;
  coachOpen: boolean;
  coachWidth: number;
  /** Bumped to ask the Coach drawer to run a report, for example after an import. */
  coachRunToken: number;
  /** The trade a Coach chip asked the Trades table to scroll to and highlight. */
  highlightTradeKey: string | null;
  selection: TradeSelection | null;
  setSelection: (selection: TradeSelection | null) => void;
  setCoachOpen: (open: boolean) => void;
  setCoachWidth: (width: number) => void;
  requestCoachRun: () => void;
  highlightTrade: (key: string | null) => void;
  setRoute: (route: Route) => void;
  toggleColorBlind: () => void;
  setColumns: (columns: TradeColumn[]) => void;
  selectTrade: (key: string | null) => void;
  setUndo: (entry: UndoEntry | null) => void;
}

export const useUi = create<UiStore>()((set, get) => ({
  route: routeFromPath(globalThis.location?.pathname ?? "/"),
  colorBlind: readColorBlind(),
  columns: readColumns(),
  selectedTradeKey: null,
  undo: null,
  coachOpen: false,
  coachWidth: readCoachWidth(),
  coachRunToken: 0,
  highlightTradeKey: null,
  selection: null,
  setSelection: (selection) => set({ selection }),
  setCoachOpen: (open) => set({ coachOpen: open }),
  setCoachWidth: (width) => {
    const next = clampCoachWidth(width, window.innerWidth);
    try {
      window.localStorage.setItem(COACH_WIDTH_KEY, String(next));
    } catch {
      // Keep the width for this session.
    }
    set({ coachWidth: next });
  },
  requestCoachRun: () => set({ coachOpen: true, coachRunToken: get().coachRunToken + 1 }),
  highlightTrade: (key) => set({ highlightTradeKey: key }),
  setRoute: (route) => {
    if (globalThis.location && routeFromPath(location.pathname) !== route) {
      history.pushState(null, "", route === "dashboard" ? "/" : "/" + route);
    }
    set({ route, selectedTradeKey: null, highlightTradeKey: null });
  },
  toggleColorBlind: () => {
    const next = !get().colorBlind;
    try {
      window.localStorage.setItem(COLOR_BLIND_KEY, String(next));
    } catch {
      // Storage can be unavailable. The setting still applies for this session.
    }
    applyColorBlind(next);
    set({ colorBlind: next });
  },
  setColumns: (columns) => {
    const chosen = columns.length > 0 ? columns : [...defaultColumns];
    try {
      window.localStorage.setItem(COLUMNS_KEY, JSON.stringify(chosen));
    } catch {
      // Same as above: keep the choice in memory.
    }
    set({ columns: chosen });
  },
  selectTrade: (key) => set({ selectedTradeKey: key }),
  setUndo: (entry) => set({ undo: entry }),
}));
