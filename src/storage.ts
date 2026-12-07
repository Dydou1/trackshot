import type { ModeId } from './modes/types';
import type { Verdict } from './analysis/diagnosis';

export interface Settings {
  gameId: string;
  value: number;
  dpi: number;
  fov: number;
}

export interface HistoryEntry {
  date: string;
  mode: ModeId;
  score: number;
  cm360: number;
  verdict: Verdict;
}

const SETTINGS_KEY = 'trackshot.settings';
const HISTORY_KEY = 'trackshot.history';
const HISTORY_MAX = 30;

export const DEFAULT_SETTINGS: Settings = { gameId: 'valorant', value: 0.35, dpi: 800, fov: 103 };

function read<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function write(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* stockage indisponible (navigation privée…) : on ignore */
  }
}

export function loadSettings(): Settings {
  return { ...DEFAULT_SETTINGS, ...read<Partial<Settings>>(SETTINGS_KEY, {}) };
}

export function saveSettings(s: Settings): void {
  write(SETTINGS_KEY, s);
}

export function loadHistory(): HistoryEntry[] {
  const h = read<unknown>(HISTORY_KEY, []);
  return Array.isArray(h) ? (h as HistoryEntry[]) : [];
}

export function pushHistory(entry: HistoryEntry): void {
  write(HISTORY_KEY, [entry, ...loadHistory()].slice(0, HISTORY_MAX));
}
