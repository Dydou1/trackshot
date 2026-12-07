import { describe, expect, it } from 'vitest';
import { diagnoseFlick, diagnoseTracking } from '../src/analysis/diagnosis';
import { FlickAnalyzer, summarizeFlicks, type FlickRecord } from '../src/analysis/flick';
import { TrackingAnalyzer } from '../src/analysis/tracking';

/**
 * Simule un geste : déplacement en cloche (profil de vitesse lisse) de 0 à
 * `stopAt` × distance le long de l'axe, puis éventuellement une correction
 * jusqu'à la cible, échantillonné à 144 images/s.
 */
function simulateFlick(stopAt: number, withCorrection: boolean): FlickRecord {
  const target = { az: 30, el: 0 };
  const a = new FlickAnalyzer(0, 0, target.az, target.el, 1.5, 0);
  const fps = 144;
  let t = 0;
  const move = (from: number, to: number, duration: number) => {
    const steps = Math.round(duration * fps);
    for (let i = 1; i <= steps; i++) {
      const u = i / steps;
      const s = u * u * (3 - 2 * u); // smoothstep
      t += 1 / fps;
      a.sample(t, (from + (to - from) * s) * target.az, 0);
    }
  };
  const pause = (duration: number) => {
    for (let i = 0; i < Math.round(duration * fps); i++) {
      t += 1 / fps;
      a.sample(t, stopAt * target.az, 0);
    }
  };
  move(0, stopAt, 0.18);
  pause(0.08);
  if (withCorrection) {
    move(stopAt, 1, 0.12);
    t += 0.05;
  }
  return a.finish(t, target.az, target.el);
}

describe('FlickAnalyzer', () => {
  it('détecte un dépassement', () => {
    const r = simulateFlick(1.25, true);
    expect(r.outcome).toBe('overshoot');
    expect(r.corrections).toBe(1);
  });

  it('détecte un flick trop court', () => {
    const r = simulateFlick(0.75, true);
    expect(r.outcome).toBe('undershoot');
    expect(r.corrections).toBe(1);
  });

  it('détecte un flick précis', () => {
    const r = simulateFlick(1, false);
    expect(r.outcome).toBe('precise');
    expect(r.corrections).toBe(0);
  });
});

describe('diagnostics', () => {
  const records = (over: number, under: number, precise: number): FlickRecord[] => [
    ...Array.from({ length: over }, () => ({ distanceDeg: 30, timeMs: 400, outcome: 'overshoot' as const, corrections: 1 })),
    ...Array.from({ length: under }, () => ({ distanceDeg: 30, timeMs: 400, outcome: 'undershoot' as const, corrections: 1 })),
    ...Array.from({ length: precise }, () => ({ distanceDeg: 30, timeMs: 400, outcome: 'precise' as const, corrections: 0 })),
  ];

  it('beaucoup de dépassements → sensibilité trop haute, cm/360 augmenté', () => {
    const d = diagnoseFlick(summarizeFlicks(records(10, 2, 8), 22));
    expect(d.verdict).toBe('high');
    expect(d.cm360Factor).toBeGreaterThan(1);
  });

  it('beaucoup de flicks trop courts → sensibilité trop basse, cm/360 réduit', () => {
    const d = diagnoseFlick(summarizeFlicks(records(1, 12, 7), 20));
    expect(d.verdict).toBe('low');
    expect(d.cm360Factor).toBeLessThan(1);
  });

  it('équilibré → aucune suggestion', () => {
    expect(diagnoseFlick(summarizeFlicks(records(4, 6, 10), 20)).verdict).toBe('balanced');
  });

  it('trop peu de cibles → pas de conclusion', () => {
    expect(diagnoseFlick(summarizeFlicks(records(3, 0, 1), 4)).verdict).toBe('unknown');
  });

  it('tracking : viseur souvent devant la cible → trop haute', () => {
    const a = new TrackingAnalyzer();
    // cible vers la droite (vel +30°/s), viseur 5° à droite = en avance
    for (let i = 0; i < 100; i++) a.sample(0.01, 5, 0, 0, 0, 30, 0, 2, 1);
    expect(a.summary().aheadRate).toBe(1);
    expect(diagnoseTracking(a.summary()).verdict).toBe('high');
  });

  it('tracking : viseur sur la cible → 100 % sur la cible', () => {
    const a = new TrackingAnalyzer();
    for (let i = 0; i < 100; i++) a.sample(0.01, 0.5, 0, 0, 0, 30, 0, 2, 1);
    expect(a.summary().onTargetRate).toBe(1);
  });
});

describe('passage de l’azimut par ±180°', () => {
  it('un flick précis de 170° à -170° (20° vers la droite) est bien analysé', () => {
    const a = new FlickAnalyzer(170, 0, -170, 0, 1.5, 0);
    let t = 0;
    for (let i = 1; i <= 30; i++) {
      t += 1 / 144;
      const u = i / 30;
      const s = u * u * (3 - 2 * u);
      const az = 170 + 20 * s; // dépasse 180 puis revient à -180…
      a.sample(t, az >= 180 ? az - 360 : az, 0);
    }
    for (let i = 0; i < 15; i++) a.sample((t += 1 / 144), -170, 0);
    const r = a.finish(t, -170, 0);
    expect(r.distanceDeg).toBeCloseTo(20, 5);
    expect(r.outcome).toBe('precise');
  });
});
