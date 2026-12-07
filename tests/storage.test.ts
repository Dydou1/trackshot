import { beforeEach, describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS, loadHistory, loadSettings } from '../src/storage';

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
