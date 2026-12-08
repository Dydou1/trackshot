import type { Verdict } from './analysis/diagnosis';
import type { ModeId } from './modes/types';

/**
 * Persistance locale (localStorage) et export/import.
 *
 * Règle de sécurité : tout ce qui vient du localStorage ou d'un fichier
 * importé est NON FIABLE (modifiable par n'importe qui). Chaque champ est
 * validé avant usage ; ce qui ne passe pas est ignoré.
 */
export type HistoryMode = ModeId | 'finder';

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
export const HISTORY_MAX = 200;

/** Format du fichier d'export. */
const EXPORT_APP = 'trackshot';
const EXPORT_VERSION = 1;
/** Taille maximale d'un fichier importé (1 Mo) : évite de bloquer la page. */
export const IMPORT_MAX_BYTES = 1_000_000;

export const DEFAULT_SETTINGS: Settings = { gameId: 'valorant', value: 0.35, dpi: 800, fov: 103 };

function read(key: string): unknown {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as unknown) : undefined;
  } catch {
    return undefined;
  }
}

function write(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* stockage indisponible (navigation privée, quota…) : on ignore */
  }
}

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const positive = (v: unknown, fallback: number): number =>
  typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : fallback;

const MODES: readonly string[] = ['flick', 'precision', 'tracking', 'finder'];
const VERDICTS: readonly string[] = ['high', 'low', 'balanced', 'unknown'];

/** Réglages validés champ par champ ; valeur par défaut pour tout champ invalide. */
export function parseSettings(raw: unknown): Settings {
  const o = isObject(raw) ? raw : {};
  return {
    gameId: typeof o.gameId === 'string' && o.gameId.length <= 32 ? o.gameId : DEFAULT_SETTINGS.gameId,
    value: positive(o.value, DEFAULT_SETTINGS.value),
    dpi: positive(o.dpi, DEFAULT_SETTINGS.dpi),
    fov: positive(o.fov, DEFAULT_SETTINGS.fov),
  };
}

export function isHistoryEntry(e: unknown): e is HistoryEntry {
  return (
    isObject(e) &&
    typeof e.date === 'string' &&
    e.date.length <= 40 &&
    !Number.isNaN(Date.parse(e.date)) &&
    typeof e.mode === 'string' &&
    MODES.includes(e.mode) &&
    typeof e.score === 'number' &&
    Number.isFinite(e.score) &&
    e.score >= 0 &&
    typeof e.cm360 === 'number' &&
    Number.isFinite(e.cm360) &&
    e.cm360 > 0 &&
    typeof e.verdict === 'string' &&
    VERDICTS.includes(e.verdict)
  );
}

/** Ne garde que les champs connus (aucune propriété inattendue ne survit). */
function cleanEntry(e: HistoryEntry): HistoryEntry {
  return { date: e.date, mode: e.mode, score: e.score, cm360: e.cm360, verdict: e.verdict };
}

export function loadSettings(): Settings {
  return parseSettings(read(SETTINGS_KEY));
}

export function saveSettings(s: Settings): void {
  write(SETTINGS_KEY, s);
}

/** Historique, du plus récent au plus ancien. */
export function loadHistory(): HistoryEntry[] {
  const h = read(HISTORY_KEY);
  return Array.isArray(h) ? h.filter(isHistoryEntry).map(cleanEntry).slice(0, HISTORY_MAX) : [];
}

export function pushHistory(entry: HistoryEntry): void {
  write(HISTORY_KEY, [entry, ...loadHistory()].slice(0, HISTORY_MAX));
}

// ---------------------------------------------------------------- export / import

/** Contenu du fichier d'export (JSON lisible). */
export function exportData(now = new Date()): string {
  return JSON.stringify(
    {
      app: EXPORT_APP,
      version: EXPORT_VERSION,
      exportedAt: now.toISOString(),
      settings: loadSettings(),
      history: loadHistory(),
    },
    null,
    2,
  );
}

export class ImportError extends Error {}

export interface ImportResult {
  settings: Settings;
  /** Sessions ajoutées à l'historique. */
  added: number;
  /** Sessions ignorées : invalides ou déjà présentes. */
  ignored: number;
}

const entryKey = (e: HistoryEntry) => `${e.date}|${e.mode}|${e.score}|${e.cm360}`;

/**
 * Importe un fichier d'export : remplace les réglages et FUSIONNE l'historique
 * (doublons ignorés, tri du plus récent au plus ancien, limité à HISTORY_MAX).
 * Lève ImportError avec un message en français si le fichier est refusé.
 */
export function importData(text: string): ImportResult {
  if (text.length > IMPORT_MAX_BYTES) throw new ImportError('Fichier trop volumineux (1 Mo maximum).');
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    throw new ImportError("Ce fichier n'est pas un JSON valide.");
  }
  if (!isObject(data) || data.app !== EXPORT_APP) {
    throw new ImportError("Ce fichier n'est pas un export Trackshot.");
  }
  if (data.version !== EXPORT_VERSION) {
    throw new ImportError("Version d'export non prise en charge.");
  }

  const settings = parseSettings(data.settings);
  const incoming = Array.isArray(data.history) ? data.history : [];
  const current = loadHistory();
  const known = new Set(current.map(entryKey));
  const fresh: HistoryEntry[] = [];
  for (const raw of incoming) {
    if (!isHistoryEntry(raw)) continue;
    const e = cleanEntry(raw);
    const key = entryKey(e);
    if (known.has(key)) continue;
    known.add(key);
    fresh.push(e);
  }
  const merged = [...current, ...fresh]
    .sort((a, b) => Date.parse(b.date) - Date.parse(a.date))
    .slice(0, HISTORY_MAX);

  saveSettings(settings);
  write(HISTORY_KEY, merged);
  return { settings, added: fresh.length, ignored: incoming.length - fresh.length };
}
