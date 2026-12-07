import { diagnoseFlick } from '../analysis/diagnosis';
import { FlickAnalyzer, summarizeFlicks, type FlickRecord } from '../analysis/flick';
import type { Engine, Target } from '../engine/engine';
import { angleBetween, DEG, rand } from '../math';
import { pct, SESSION_DURATION_S, type GameMode, type ModeResult, type ShotResult } from './types';

/** Réglages d'un exercice « cibles à toucher une par une ». */
export interface FlickConfig {
  id: 'flick' | 'precision';
  name: string;
  /** Rayon angulaire de la cible (°). */
  radiusDeg: number;
  /** Distance (°) entre le viseur et la nouvelle cible. */
  minDist: number;
  maxDist: number;
  /** Zone où les cibles peuvent apparaître (°). */
  azMax: number;
  elMin: number;
  elMax: number;
  color: number;
}

/** Flick : grands déplacements rapides vers des cibles moyennes. */
export const FLICK_CONFIG: FlickConfig = {
  id: 'flick',
  name: 'Flick',
  radiusDeg: 1.5,
  minDist: 10,
  maxDist: 55,
  azMax: 35,
  elMin: -10,
  elMax: 14,
  color: 0xff4d6d,
};

/** Micro-précision : petites cibles proches, pour mesurer le contrôle fin. */
export const PRECISION_CONFIG: FlickConfig = {
  id: 'precision',
  name: 'Micro-précision',
  radiusDeg: 0.75,
  minDist: 3,
  maxDist: 9,
  azMax: 20,
  elMin: -8,
  elMax: 10,
  color: 0xffb84d,
};

/** Des cibles apparaissent une par une, il faut les toucher au plus vite. */
export class FlickMode implements GameMode {
  readonly id: FlickConfig['id'];
  readonly name: string;

  private readonly target: Target;
  private analyzer?: FlickAnalyzer;
  private readonly records: FlickRecord[] = [];
  private clicks = 0;
  private startT = 0;

  constructor(
    private readonly engine: Engine,
    private readonly config: FlickConfig = FLICK_CONFIG,
    private readonly durationS: number = SESSION_DURATION_S,
  ) {
    this.id = config.id;
    this.name = config.name;
    this.target = engine.createTarget(config.radiusDeg, config.color);
    this.target.visible = false;
  }

  start(t: number): void {
    this.startT = t;
    this.spawn(t);
  }

  update(t: number): void {
    this.analyzer?.sample(t, this.engine.az, this.engine.el);
  }

  shoot(t: number): ShotResult {
    if (!this.analyzer) return null;
    this.clicks++;
    const { az, el } = this.engine;
    if (angleBetween(az, el, this.target.az, this.target.el) > this.config.radiusDeg) return 'miss';
    this.records.push(this.analyzer.finish(t, az, el));
    this.spawn(t);
    return 'hit';
  }

  timeLeft(t: number): number {
    return Math.max(0, this.durationS - (t - this.startT));
  }

  hud(): string {
    const acc = this.clicks ? Math.round((this.records.length / this.clicks) * 100) : 100;
    return `${this.records.length} cibles · ${acc} % précision`;
  }

  result(): ModeResult {
    const s = summarizeFlicks(this.records, this.clicks);
    return {
      mode: this.id,
      modeName: this.name,
      score: Math.round(s.hits * s.accuracy * 100),
      metrics: [
        { label: 'Cibles touchées', value: String(s.hits) },
        { label: 'Précision des clics', value: pct(s.accuracy) },
        { label: 'Temps moyen par cible', value: `${Math.round(s.avgTimeMs)} ms` },
        { label: 'Gestes précis', value: pct(s.preciseRate) },
        { label: 'Dépassements', value: pct(s.overshootRate) },
        { label: 'Trop courts', value: pct(s.undershootRate) },
        { label: 'Corrections par cible', value: s.avgCorrections.toFixed(1) },
      ],
      diagnosis: diagnoseFlick(s),
    };
  }

  dispose(): void {
    this.engine.removeTarget(this.target);
  }

  /** Place la cible suivante à une distance [minDist, maxDist] du viseur, dans la zone. */
  private spawn(t: number): void {
    const { az, el } = this.engine;
    const c = this.config;
    let taz = rand(-c.azMax, c.azMax);
    let tel = rand(c.elMin, c.elMax);
    for (let i = 0; i < 30; i++) {
      const dir = rand(0, 360) * DEG;
      const dist = rand(c.minDist, c.maxDist);
      const caz = az + dist * Math.cos(dir);
      const cel = el + dist * Math.sin(dir);
      if (Math.abs(caz) <= c.azMax && cel >= c.elMin && cel <= c.elMax) {
        taz = caz;
        tel = cel;
        break;
      }
    }
    this.target.setAngles(taz, tel);
    this.target.visible = true;
    this.analyzer = new FlickAnalyzer(az, el, taz, tel, c.radiusDeg, t);
  }
}
