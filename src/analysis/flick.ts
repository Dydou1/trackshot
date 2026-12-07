/**
 * Analyse d'un flick (un déplacement rapide vers une cible).
 *
 * Un geste de visée se décompose en un « mouvement principal » rapide, suivi
 * éventuellement de petites corrections. On regarde où s'arrête le mouvement
 * principal, projeté sur l'axe départ → cible :
 *   - au-delà de la cible       → dépassement (overshoot)
 *   - avant d'atteindre la cible → trop court (undershoot)
 *   - dans la cible             → précis
 */
import { wrapDeg } from '../math';

export type FlickOutcome = 'overshoot' | 'undershoot' | 'precise';

export interface FlickRecord {
  distanceDeg: number;
  timeMs: number;
  outcome: FlickOutcome;
  corrections: number;
}

/** Vitesse (°/s) au-dessus de laquelle on considère que la souris bouge. */
const MOVE_START = 40;
/** Fin du mouvement principal : vitesse < 15 % du pic. */
const PRIMARY_END_RATIO = 0.15;
/** Constante de lissage de la vitesse (s). */
const SMOOTH_TAU = 0.03;

export class FlickAnalyzer {
  private readonly dirAz: number;
  private readonly dirEl: number;
  private readonly distance: number;
  private readonly tolerance: number;

  private lastT: number;
  private lastAz: number;
  private lastEl: number;
  private speed = 0;
  private peak = 0;
  private moving = false;
  private primaryDone = false;
  private outcome?: FlickOutcome;
  private corrections = 0;

  constructor(
    private readonly startAz: number,
    private readonly startEl: number,
    targetAz: number,
    targetEl: number,
    targetRadiusDeg: number,
    private readonly startT: number,
  ) {
    const dAz = wrapDeg(targetAz - startAz);
    const dEl = targetEl - startEl;
    this.distance = Math.hypot(dAz, dEl) || 1e-6;
    this.dirAz = dAz / this.distance;
    this.dirEl = dEl / this.distance;
    this.tolerance = targetRadiusDeg / this.distance;
    this.lastT = startT;
    this.lastAz = startAz;
    this.lastEl = startEl;
  }

  /** À appeler à chaque image avec la position de visée actuelle. */
  sample(t: number, az: number, el: number): void {
    const dt = t - this.lastT;
    if (dt <= 0) return;
    const instant = Math.hypot(wrapDeg(az - this.lastAz), el - this.lastEl) / dt;
    const alpha = 1 - Math.exp(-dt / SMOOTH_TAU);
    this.speed += (instant - this.speed) * alpha;
    this.lastT = t;
    this.lastAz = az;
    this.lastEl = el;

    if (!this.moving && this.speed > MOVE_START) {
      this.moving = true;
      if (this.primaryDone) this.corrections++;
    }
    if (!this.primaryDone) this.peak = Math.max(this.peak, this.speed);

    if (this.moving) {
      const endThreshold = this.primaryDone
        ? MOVE_START / 2
        : Math.max(MOVE_START / 2, this.peak * PRIMARY_END_RATIO);
      if (this.speed < endThreshold) {
        this.moving = false;
        if (!this.primaryDone) {
          this.primaryDone = true;
          this.outcome = this.classify(az, el);
        }
      }
    }
  }

  /** À appeler quand la cible est touchée. */
  finish(t: number, az: number, el: number): FlickRecord {
    this.sample(t, az, el);
    return {
      distanceDeg: this.distance,
      timeMs: (t - this.startT) * 1000,
      // Clic pendant le mouvement principal : la cible est touchée, donc précis.
      outcome: this.outcome ?? 'precise',
      corrections: this.corrections,
    };
  }

  /** Progression le long de l'axe départ → cible (1 = centre de la cible). */
  private progress(az: number, el: number): number {
    return (wrapDeg(az - this.startAz) * this.dirAz + (el - this.startEl) * this.dirEl) / this.distance;
  }

  private classify(az: number, el: number): FlickOutcome {
    const p = this.progress(az, el);
    if (p > 1 + this.tolerance) return 'overshoot';
    if (p < 1 - this.tolerance) return 'undershoot';
    return 'precise';
  }
}

export interface FlickSummary {
  hits: number;
  clicks: number;
  accuracy: number;
  avgTimeMs: number;
  overshootRate: number;
  undershootRate: number;
  preciseRate: number;
  avgCorrections: number;
}

export function summarizeFlicks(records: FlickRecord[], clicks: number): FlickSummary {
  const n = records.length;
  const count = (o: FlickOutcome) => records.filter((r) => r.outcome === o).length;
  const avg = (f: (r: FlickRecord) => number) => (n ? records.reduce((s, r) => s + f(r), 0) / n : 0);
  return {
    hits: n,
    clicks,
    accuracy: clicks ? n / clicks : 0,
    avgTimeMs: avg((r) => r.timeMs),
    overshootRate: n ? count('overshoot') / n : 0,
    undershootRate: n ? count('undershoot') / n : 0,
    preciseRate: n ? count('precise') / n : 0,
    avgCorrections: avg((r) => r.corrections),
  };
}
