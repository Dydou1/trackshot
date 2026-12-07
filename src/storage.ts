import type { ModeId } from './modes/types';

export type HistoryMode = ModeId | 'finder';
import type { Verdict } from './analysis/diagnosis';

export interface Settings {
  gameId: string;
  value: number;
  dpi: number;
  fov: number;
}

export interface HistoryEntry {
  date: string;
  mode: HistoryMode;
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

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null;
const positive = (v: unknown, fallback: number): number =>
  typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : fallback;

const MODES: readonly string[] = ['flick', 'precision', 'tracking', 'finder'];
const VERDICTS: readonly string[] = ['high', 'low', 'balanced', 'unknown'];

/** Le localStorage est modifiable par l'utilisateur : on valide chaque champ. */
export function loadSettings(): Settings {
  const raw = read<unknown>(SETTINGS_KEY, {});
  const o = isObject(raw) ? raw : {};
  return {
    gameId: typeof o.gameId === 'string' ? o.gameId : DEFAULT_SETTINGS.gameId,
    value: positive(o.value, DEFAULT_SETTINGS.value),
    dpi: positive(o.dpi, DEFAULT_SETTINGS.dpi),
    fov: positive(o.fov, DEFAULT_SETTINGS.fov),
  };
}

export function saveSettings(s: Settings): void {
  write(SETTINGS_KEY, s);
}

function isHistoryEntry(e: unknown): e is HistoryEntry {
  return (
    isObject(e) &&
    typeof e.date === 'string' &&
    !Number.isNaN(Date.parse(e.date)) &&
    typeof e.mode === 'string' &&
    MODES.includes(e.mode) &&
    typeof e.score === 'number' &&
    Number.isFinite(e.score) &&
    typeof e.cm360 === 'number' &&
    Number.isFinite(e.cm360) &&
    typeof e.verdict === 'string' &&
    VERDICTS.includes(e.verdict)
  );
}

export function loadHistory(): HistoryEntry[] {
  const h = read<unknown>(HISTORY_KEY, []);
  return Array.isArray(h) ? h.filter(isHistoryEntry).slice(0, HISTORY_MAX) : [];
}

export function pushHistory(entry: HistoryEntry): void {
  write(HISTORY_KEY, [entry, ...loadHistory()].slice(0, HISTORY_MAX));
}
