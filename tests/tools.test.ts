import { describe, expect, it } from 'vitest';
import {
  detectAcceleration,
  matchesDisplayScaling,
  measureDpi,
  median,
  spread,
  validateStroke,
  type Stroke,
} from '../src/tools/analysis';

const s = (counts: number, durationS: number): Stroke => ({ counts, durationS });

describe('outils : utilitaires', () => {
  it('médiane et écart', () => {
    expect(median([3, 1, 2])).toBe(2);
    expect(median([4, 1, 3, 2])).toBe(2.5);
    expect(median([])).toBe(0);
    expect(spread([95, 100, 105])).toBeCloseTo(0.1, 10);
  });

  it('valide la durée et la distance des glissés', () => {
    expect(validateStroke(s(3000, 0.8), 'dpi')).toBeNull();
    expect(validateStroke(s(50, 0.8), 'dpi')).toContain('trop court');
    expect(validateStroke(s(3000, 0.2), 'dpi')).toContain('Trop rapide');
    expect(validateStroke(s(3000, 1.4), 'slow')).toBeNull();
    expect(validateStroke(s(3000, 0.6), 'slow')).toContain('au moins 1,00 s');
    expect(validateStroke(s(3000, 0.2), 'fast')).toBeNull();
    expect(validateStroke(s(3000, 0.5), 'fast')).toContain('moins de 0,35 s');
    expect(validateStroke(s(3000, 0.01), 'fast')).toContain('trop bref');
  });
});

describe('mesure du DPI', () => {
  it('10 cm parcourus à 1600 DPI → 1600', () => {
    const counts = (10 / 2.54) * 1600; // 6299 counts
    const r = measureDpi([s(counts * 0.99, 1), s(counts, 1), s(counts * 1.01, 1)], 10);
    expect(r.dpi).toBeCloseTo(1600, 6);
    expect(r.reliable).toBe(true);
  });

  it('mesures trop dispersées → non fiable', () => {
    expect(measureDpi([s(3000, 1), s(3300, 1), s(3600, 1)], 10).reliable).toBe(false);
  });

  it('refuse une distance invalide ou aucune mesure', () => {
    expect(() => measureDpi([s(3000, 1)], 0)).toThrow(RangeError);
    expect(() => measureDpi([], 10)).toThrow(RangeError);
  });

  it("reconnaît un écart dû à la mise à l'échelle de l'écran", () => {
    expect(matchesDisplayScaling(1200, 800, 1.5)).toBe(true);
    expect(matchesDisplayScaling(640, 800, 1.25)).toBe(true);
    expect(matchesDisplayScaling(830, 800, 1.5)).toBe(false);
    expect(matchesDisplayScaling(1200, 800, 1)).toBe(false);
  });
});

describe("détection d'accélération", () => {
  const slow = [s(4000, 1.5), s(4040, 1.6), s(3980, 1.4)];

  it('même distance lente et rapide → aucune accélération', () => {
    const r = detectAcceleration(slow, [s(4020, 0.2), s(3990, 0.15), s(4050, 0.25)]);
    expect(r.verdict).toBe('none');
    expect(r.ratio).toBeCloseTo(1, 1);
  });

  it('les gestes rapides parcourent 20 % de plus → accélération', () => {
    expect(detectAcceleration(slow, [s(4800, 0.2), s(4850, 0.2), s(4780, 0.2)]).verdict).toBe('acceleration');
  });

  it('les gestes rapides parcourent 20 % de moins → décélération', () => {
    expect(detectAcceleration(slow, [s(3200, 0.2), s(3250, 0.2), s(3180, 0.2)]).verdict).toBe('deceleration');
  });

  it('écart de 6 % → incertain (à refaire)', () => {
    const r = detectAcceleration(slow, [s(4240, 0.2), s(4250, 0.2), s(4230, 0.2)]);
    expect(r).toMatchObject({ verdict: 'uncertain', reason: 'borderline' });
  });

  it('vitesses trop proches → incertain', () => {
    const r = detectAcceleration(slow, [s(4000, 0.9), s(4000, 0.8), s(4000, 1)]);
    expect(r).toMatchObject({ verdict: 'uncertain', reason: 'speed' });
  });

  it('distances trop irrégulières → incertain, sauf écart flagrant', () => {
    const irregular = [s(3700, 0.2), s(4100, 0.2), s(4300, 0.2)];
    expect(detectAcceleration(slow, irregular)).toMatchObject({ verdict: 'uncertain', reason: 'irregular' });
    expect(detectAcceleration(slow, [s(5500, 0.2), s(6000, 0.2), s(5200, 0.2)]).verdict).toBe('acceleration');
  });
});
