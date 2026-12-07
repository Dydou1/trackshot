import { describe, expect, it } from 'vitest';
import { cm360ToInput, convertAll, getGame, inputToCm360 } from '../src/games';
import { cm360FromSens, degreesPerCount, sensFromCm360 } from '../src/sens';

describe('calculs de sensibilité', () => {
  it('calcule le cm/360 de CS2 (sens 2 à 800 DPI ≈ 26 cm)', () => {
    expect(cm360FromSens(2, 0.022, 800)).toBeCloseTo(25.98, 1);
  });

  it('cm/360 et sensibilité sont réciproques', () => {
    const cm = cm360FromSens(0.35, 0.07, 800);
    expect(sensFromCm360(cm, 0.07, 800)).toBeCloseTo(0.35, 10);
  });

  it('degrés par count × counts par tour = 360°', () => {
    const cm360 = 40;
    const dpi = 1600;
    const countsPerTurn = (cm360 / 2.54) * dpi;
    expect(degreesPerCount(cm360, dpi) * countsPerTurn).toBeCloseTo(360, 8);
  });
});

describe('conversions entre jeux', () => {
  it('CS2 → Valorant : divise par ~3,18', () => {
    const cm = inputToCm360(getGame('cs2'), 1.6, 800);
    expect(cm360ToInput(getGame('valorant'), cm, 800)).toBeCloseTo(1.6 / 3.1818, 3);
  });

  it('Fortnite 8 % ≈ CS2 2.0', () => {
    const cm = inputToCm360(getGame('fortnite'), 8, 800);
    expect(cm360ToInput(getGame('cs2'), cm, 800)).toBeCloseTo(2.02, 1);
  });

  it('Call of Duty et Overwatch partagent le même yaw', () => {
    const cm = 30;
    expect(cm360ToInput(getGame('cod'), cm, 800)).toBeCloseTo(cm360ToInput(getGame('overwatch'), cm, 800), 10);
  });

  it('Battlefield et cm/360 direct utilisent la valeur saisie telle quelle', () => {
    expect(inputToCm360(getGame('battlefield'), 42, 800)).toBe(42);
    expect(inputToCm360(getGame('custom'), 42, 800)).toBe(42);
  });

  it('le tableau exclut « cm/360 direct » et guide pour Battlefield', () => {
    const rows = convertAll(35, 800);
    expect(rows.find((r) => r.game.id === 'custom')).toBeUndefined();
    expect(rows.find((r) => r.game.id === 'battlefield')?.text).toContain('35.0 cm/360');
  });
});

describe('préréglages de FOV', () => {
  it('chaque jeu (hors cm/360 direct) a un FOV plausible et sa source', () => {
    for (const id of ['valorant', 'fortnite', 'cod', 'battlefield', 'cs2', 'apex', 'overwatch']) {
      const g = getGame(id);
      expect(g.fov).toBeGreaterThanOrEqual(60);
      expect(g.fov).toBeLessThanOrEqual(140);
      expect(g.fovNote).toBeTruthy();
    }
    expect(getGame('custom').fov).toBeUndefined();
  });

  it('CS2 et Apex : 90° en 4:3 correspondent bien à ~106° en 16:9', () => {
    const DEG = Math.PI / 180;
    const hfov169 = (2 * Math.atan(Math.tan((90 * DEG) / 2) * (16 / 9) / (4 / 3))) / DEG;
    expect(Math.round(hfov169)).toBe(getGame('cs2').fov);
    expect(Math.round(hfov169)).toBe(getGame('apex').fov);
  });
});

describe('graphiques : graduation « ronde »', () => {
  it('arrondit vers le haut à 1, 2, 2,5, 5 × 10ⁿ', async () => {
    const { niceCeil } = await import('../src/ui/line-chart');
    expect(niceCeil(87)).toBe(100);
    expect(niceCeil(230)).toBe(250);
    expect(niceCeil(4100)).toBe(5000);
    expect(niceCeil(1.7)).toBe(2);
    expect(niceCeil(0)).toBe(1);
  });
});
