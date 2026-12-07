import { diagnoseFlick } from '../analysis/diagnosis';
import { FlickAnalyzer, summarizeFlicks, type FlickRecord } from '../analysis/flick';
import type { Engine, Target } from '../engine/engine';
import { angleBetween, rand } from '../math';
import { pct, SESSION_DURATION_S, type GameMode, type ModeResult, type ShotResult } from './types';

const RADIUS_DEG = 1.5;
const MIN_DIST = 10;
const MAX_DIST = 55;

/** Flick : des cibles apparaissent une par une, il faut les toucher au plus vite. */
export class FlickMode implements GameMode {
  readonly id = 'flick';
  readonly name = 'Flick';

  private readonly target: Target;
  private analyzer?: FlickAnalyzer;
  private readonly records: FlickRecord[] = [];
  private clicks = 0;
  private startT = 0;

  constructor(private readonly engine: Engine) {
    this.target = engine.createTarget(RADIUS_DEG, 0xff4d6d);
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
    if (angleBetween(az, el, this.target.az, this.target.el) > RADIUS_DEG) return 'miss';
    this.records.push(this.analyzer.finish(t, az, el));
    this.spawn(t);
    return 'hit';
  }

  timeLeft(t: number): number {
    return Math.max(0, SESSION_DURATION_S - (t - this.startT));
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
        { label: 'Flicks précis', value: pct(s.preciseRate) },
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

  private spawn(t: number): void {
    const { az, el } = this.engine;
    let taz = 0;
    let tel = 0;
    for (let i = 0; i < 30; i++) {
      taz = rand(-35, 35);
      tel = rand(-10, 14);
      const d = angleBetween(az, el, taz, tel);
      if (d >= MIN_DIST && d <= MAX_DIST) break;
    }
    this.target.setAngles(taz, tel);
    this.target.visible = true;
    this.analyzer = new FlickAnalyzer(az, el, taz, tel, RADIUS_DEG, t);
  }
}
