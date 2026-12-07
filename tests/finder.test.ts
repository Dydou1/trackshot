import { describe, expect, it } from 'vitest';
import { FINDER_SEGMENTS, MAX_TRIALS, SensitivityFinder, type FinderTrial, type TrialScores } from '../src/finder/finder';

/** Générateur pseudo-aléatoire déterministe (tests reproductibles). */
function seeded(seed: number): () => number {
  let s = seed;
  return () => {
    s = (s * 1664525 + 1013904223) % 4294967296;
    return s / 4294967296;
  };
}

/** Joueur simulé : performance maximale au facteur `peak`, en cloche. */
function player(peak: number, noise = 0, rng = seeded(7)) {
  return (trial: FinderTrial): TrialScores => {
    const perf = 100 * Math.exp(-(Math.log(trial.factor / peak) ** 2) / (2 * 0.25 ** 2));
    const scores: TrialScores = {};
    for (const seg of FINDER_SEGMENTS) scores[seg] = perf * (1 + noise * (rng() - 0.5));
    return scores;
  };
}

function run(finder: SensitivityFinder, play: (t: FinderTrial) => TrialScores): FinderTrial[] {
  const trials: FinderTrial[] = [];
  for (let t = finder.next(); t; t = finder.next()) {
    trials.push(t);
    finder.record(t, play(t));
    if (trials.length > 50) throw new Error('boucle infinie');
  }
  return trials;
}

describe('SensitivityFinder', () => {
  it("commence par un échauffement puis explore 5 sensibilités dans le désordre", () => {
    const f = new SensitivityFinder(40, seeded(1));
    const trials = run(f, player(1));
    expect(trials[0]).toMatchObject({ phase: 'warmup', factor: 1 });
    const explore = trials.filter((t) => t.phase === 'explore').map((t) => t.factor);
    expect([...explore].sort()).toEqual([0.7, 0.85, 1, 1.15, 1.3]);
    expect(explore).not.toEqual([0.7, 0.85, 1, 1.15, 1.3]);
  });

  it('trouve une sensibilité idéale 20 % plus rapide et la confirme en duel', () => {
    const f = new SensitivityFinder(40, seeded(2));
    const trials = run(f, player(1.2));
    const r = f.result();
    expect(r.recommendedFactor).toBeGreaterThan(1.12);
    expect(r.recommendedFactor).toBeLessThan(1.28);
    expect(r.recommendedCm360).toBeCloseTo(40 / r.recommendedFactor, 10);
    expect(r.duel).not.toBeNull();
    expect(r.confidence).toBe('high');
    expect(trials.filter((t) => t.phase === 'confirm').map((t) => t.factor === 1)).toEqual([false, true, true, false]);
    expect(f.finished).toBe(true);
  });

  it("l'affinage teste entre la meilleure valeur et sa meilleure voisine", () => {
    const f = new SensitivityFinder(40, seeded(9));
    const trials = run(f, player(1.2));
    const first = trials.find((t) => t.phase === 'refine')!;
    // Meilleure en exploration : 1,15 ; meilleure voisine : 1,3 → milieu ≈ 1,223.
    expect(first.factor).toBeCloseTo(Math.sqrt(1.15 * 1.3), 6);
  });

  it('garde la sensibilité actuelle si elle est déjà la meilleure (pas de duel)', () => {
    const f = new SensitivityFinder(40, seeded(3));
    run(f, player(1));
    const r = f.result();
    expect(r.recommendedFactor).toBeCloseTo(1, 1);
    expect(r.duel).toBeNull();
  });

  it('sort de la plage explorée si le meilleur score est au bord', () => {
    const f = new SensitivityFinder(40, seeded(4));
    const trials = run(f, player(1.7));
    expect(Math.max(...trials.map((t) => t.factor))).toBeGreaterThan(1.3);
    expect(f.result().recommendedFactor).toBeGreaterThan(1.4);
  });

  it('confiance faible quand la sensibilité ne change presque rien', () => {
    const f = new SensitivityFinder(40, seeded(5));
    run(f, () => ({ flick: 50, precision: 50, tracking: 50 }));
    expect(f.result().confidence).toBe('low');
  });

  it("ne dépasse jamais le nombre maximal d'essais, même avec du bruit", () => {
    for (let seed = 1; seed <= 20; seed++) {
      const f = new SensitivityFinder(35, seeded(seed));
      const trials = run(f, player(0.6 + seed * 0.07, 0.3, seeded(seed * 13)));
      expect(trials.length).toBeLessThanOrEqual(MAX_TRIALS);
      const r = f.result();
      expect(r.comfortCm360.min).toBeLessThanOrEqual(r.comfortCm360.max);
      expect(r.points.every((p) => p.score >= 0 && p.score <= 100 + 1e-9)).toBe(true);
      expect(Number.isFinite(r.recommendedCm360)).toBe(true);
    }
  });

  it("l'échauffement n'entre pas dans les résultats", () => {
    const f = new SensitivityFinder(40, seeded(6));
    // Échauffement exceptionnel, exploration moyenne : il ne doit pas fausser l'échelle.
    run(f, (t) => (t.phase === 'warmup' ? { flick: 1000, precision: 1000, tracking: 1000 } : player(1)(t)));
    expect(Math.max(...f.result().points.map((p) => p.score))).toBeCloseTo(100, 5);
  });

  it("données insuffisantes : garde la sensibilité de départ avec une confiance faible", () => {
    const f = new SensitivityFinder(40, seeded(10));
    // Aucun point en flick ni en micro-précision, un peu de tracking au hasard.
    run(f, (t) => ({ flick: 0, precision: 0, tracking: t.factor > 1 ? 120 : 30 }));
    const r = f.result();
    expect(r.lowData).toBe(true);
    expect(r.recommendedFactor).toBe(1);
    expect(r.recommendedCm360).toBe(40);
    expect(r.confidence).toBe('low');
  });

  it('données normales : lowData est faux', () => {
    const f = new SensitivityFinder(40, seeded(11));
    run(f, player(1.1));
    expect(f.result().lowData).toBe(false);
  });

  it("refuse d'enregistrer un essai qui n'est pas celui en cours", () => {
    const f = new SensitivityFinder(40, seeded(8));
    const t = f.next()!;
    expect(() => f.record({ ...t }, {})).toThrow();
  });

  it('refuse un cm/360 de départ invalide', () => {
    expect(() => new SensitivityFinder(0)).toThrow(RangeError);
    expect(() => new SensitivityFinder(Number.NaN)).toThrow(RangeError);
  });
});
