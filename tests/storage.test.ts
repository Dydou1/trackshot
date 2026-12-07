import { beforeEach, describe, expect, it } from 'vitest';
import {
  DEFAULT_SETTINGS,
  exportData,
  HISTORY_MAX,
  IMPORT_MAX_BYTES,
  ImportError,
  importData,
  loadHistory,
  loadSettings,
  pushHistory,
} from '../src/storage';

/** localStorage minimal en mémoire (Node n'en fournit pas). */
const store = new Map<string, string>();
globalThis.localStorage = {
  getItem: (k: string): string | null => store.get(k) ?? null,
  setItem: (k: string, v: string) => void store.set(k, v),
  removeItem: (k: string) => void store.delete(k),
  clear: () => store.clear(),
  key: () => null,
  length: 0,
};

describe('stockage local (données non fiables)', () => {
  beforeEach(() => store.clear());

  it('JSON corrompu → réglages par défaut', () => {
    store.set('trackshot.settings', '{pas du json');
    expect(loadSettings()).toEqual(DEFAULT_SETTINGS);
  });

  it('types invalides ou valeurs négatives → remplacés par les défauts', () => {
    store.set('trackshot.settings', JSON.stringify({ gameId: 42, value: '<img src=x>', dpi: -800, fov: 90 }));
    expect(loadSettings()).toEqual({ ...DEFAULT_SETTINGS, fov: 90 });
  });

  it("l'historique ignore les entrées malformées", () => {
    const ok = { date: '2026-12-07T10:00:00.000Z', mode: 'flick', score: 1200, cm360: 40, verdict: 'balanced' };
    store.set(
      'trackshot.history',
      JSON.stringify([ok, { ...ok, mode: '<script>' }, { ...ok, score: 'x' }, null, 'texte', { ...ok, date: 'hier' }]),
    );
    expect(loadHistory()).toEqual([ok]);
  });

  it("l'historique accepte les nouveaux modes (micro-précision, assistant)", () => {
    const base = { date: '2026-12-07T10:00:00.000Z', score: 0, cm360: 40, verdict: 'balanced' };
    const entries = [{ ...base, mode: 'precision' }, { ...base, mode: 'finder' }];
    store.set('trackshot.history', JSON.stringify(entries));
    expect(loadHistory()).toEqual(entries);
  });

  it("historique qui n'est pas un tableau → vide", () => {
    store.set('trackshot.history', JSON.stringify({ a: 1 }));
    expect(loadHistory()).toEqual([]);
  });
});

describe('export / import', () => {
  beforeEach(() => store.clear());

  const entry = (date: string, score = 100) => ({
    date,
    mode: 'flick' as const,
    score,
    cm360: 40,
    verdict: 'balanced' as const,
  });

  it("l'export contient les réglages et l'historique, et se réimporte à l'identique", () => {
    store.set('trackshot.settings', JSON.stringify({ gameId: 'cs2', value: 1.6, dpi: 800, fov: 106 }));
    pushHistory(entry('2026-12-01T10:00:00.000Z'));
    const file = exportData(new Date('2026-12-07T00:00:00.000Z'));
    const parsed = JSON.parse(file) as { app: string; version: number; exportedAt: string };
    expect(parsed).toMatchObject({ app: 'trackshot', version: 1, exportedAt: '2026-12-07T00:00:00.000Z' });

    store.clear();
    const r = importData(file);
    expect(r).toMatchObject({ added: 1, ignored: 0 });
    expect(loadSettings()).toEqual({ gameId: 'cs2', value: 1.6, dpi: 800, fov: 106 });
    expect(loadHistory()).toEqual([entry('2026-12-01T10:00:00.000Z')]);
  });

  it("fusionne avec l'historique existant, sans doublon, du plus récent au plus ancien", () => {
    pushHistory(entry('2026-12-02T10:00:00.000Z'));
    const file = JSON.stringify({
      app: 'trackshot',
      version: 1,
      history: [entry('2026-12-02T10:00:00.000Z'), entry('2026-12-03T10:00:00.000Z'), entry('2026-12-01T10:00:00.000Z')],
    });
    expect(importData(file)).toMatchObject({ added: 2, ignored: 1 });
    expect(loadHistory().map((e) => e.date)).toEqual([
      '2026-12-03T10:00:00.000Z',
      '2026-12-02T10:00:00.000Z',
      '2026-12-01T10:00:00.000Z',
    ]);
  });

  it("limite l'historique fusionné à HISTORY_MAX sessions", () => {
    const many = Array.from({ length: HISTORY_MAX + 50 }, (_, i) => entry(new Date(Date.UTC(2026, 0, 1, 0, i)).toISOString()));
    importData(JSON.stringify({ app: 'trackshot', version: 1, history: many }));
    expect(loadHistory()).toHaveLength(HISTORY_MAX);
  });

  it.each([
    ['pas du JSON', '<html>', "n'est pas un JSON valide"],
    ['autre application', JSON.stringify({ app: 'autre', version: 1 }), "n'est pas un export Trackshot"],
    ['tableau', JSON.stringify([1, 2]), "n'est pas un export Trackshot"],
    ['version inconnue', JSON.stringify({ app: 'trackshot', version: 99 }), 'Version'],
    ['trop gros', 'x'.repeat(IMPORT_MAX_BYTES + 1), 'trop volumineux'],
  ])('refuse un fichier invalide : %s', (_name, text, message) => {
    expect(() => importData(text)).toThrow(ImportError);
    expect(() => importData(text)).toThrow(message);
  });

  it('fichier piégé : entrées invalides ignorées, champs inconnus supprimés, réglages assainis', () => {
    const file = JSON.stringify({
      app: 'trackshot',
      version: 1,
      settings: { gameId: '<img src=x onerror=alert(1)>'.repeat(10), value: -5, dpi: 'beaucoup', fov: 90 },
      history: [
        { ...entry('2026-12-04T10:00:00.000Z'), extra: '<script>alert(1)</script>', __proto__: { polluted: true } },
        { ...entry('2026-12-05T10:00:00.000Z'), mode: '<script>' },
        { ...entry('2026-12-06T10:00:00.000Z'), score: -1 },
        { ...entry('2026-12-06T11:00:00.000Z'), cm360: 0 },
        null,
        'texte',
      ],
    });
    const r = importData(file);
    expect(r).toMatchObject({ added: 1, ignored: 5 });
    expect(loadSettings()).toEqual({ ...DEFAULT_SETTINGS, fov: 90 });
    expect(loadHistory()).toEqual([entry('2026-12-04T10:00:00.000Z')]);
    expect(Object.keys(loadHistory()[0])).toEqual(['date', 'mode', 'score', 'cm360', 'verdict']);
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
  });

  it("un fichier refusé ne modifie ni les réglages ni l'historique", () => {
    pushHistory(entry('2026-12-02T10:00:00.000Z'));
    const before = [...store.entries()];
    expect(() => importData('{"app":"trackshot","version":2}')).toThrow(ImportError);
    expect([...store.entries()]).toEqual(before);
  });
});
