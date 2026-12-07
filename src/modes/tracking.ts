import { diagnoseTracking } from '../analysis/diagnosis';
import { TrackingAnalyzer } from '../analysis/tracking';
import type { Engine, Target } from '../engine/engine';
import { rand } from '../math';
import { pct, SESSION_DURATION_S, type GameMode, type ModeResult } from './types';

const RADIUS_DEG = 2.2;
const BOUNDS = { azMin: -40, azMax: 40, elMin: -8, elMax: 14 };
const COLOR_OFF = 0x4dd2ff;
const COLOR_ON = 0x5dff9a;

/** Tracking : garder le viseur sur une cible qui change de direction. */
export class TrackingMode implements GameMode {
  readonly id = 'tracking';
  readonly name = 'Tracking';

  private readonly target: Target;
  private readonly analyzer = new TrackingAnalyzer();
  private velAz = 0;
  private velEl = 0;
  private nextChange = 0;
  private lastChange = 0;
  private startT = 0;

  constructor(
    private readonly engine: Engine,
    private readonly durationS: number = SESSION_DURATION_S,
  ) {
    this.target = engine.createTarget(RADIUS_DEG, COLOR_OFF);
    this.target.setAngles(0, 2);
  }

  start(t: number): void {
    this.startT = t;
    this.changeDirection(t);
  }

  update(t: number, dt: number): void {
    if (t >= this.nextChange) this.changeDirection(t);

    let az = this.target.az + this.velAz * dt;
    let el = this.target.el + this.velEl * dt;
    // Rebond sur les bords de la zone de jeu.
    if (az < BOUNDS.azMin || az > BOUNDS.azMax) {
      this.velAz = -this.velAz;
      this.lastChange = t;
      az = Math.min(BOUNDS.azMax, Math.max(BOUNDS.azMin, az));
    }
    if (el < BOUNDS.elMin || el > BOUNDS.elMax) {
      this.velEl = -this.velEl;
      el = Math.min(BOUNDS.elMax, Math.max(BOUNDS.elMin, el));
    }
    this.target.setAngles(az, el);

    const on = this.analyzer.sample(
      dt,
      this.engine.az,
      this.engine.el,
      az,
      el,
      this.velAz,
      this.velEl,
      RADIUS_DEG,
      t - this.lastChange,
    );
    this.target.setColor(on ? COLOR_ON : COLOR_OFF);
  }

  shoot(): null {
    return null;
  }

  timeLeft(t: number): number {
    return Math.max(0, this.durationS - (t - this.startT));
  }

  hud(): string {
    return `${pct(this.analyzer.onTargetRate)} sur la cible`;
  }

  result(): ModeResult {
    const s = this.analyzer.summary();
    return {
      mode: this.id,
      modeName: this.name,
      score: Math.round(s.onTargetRate * 1000),
      metrics: [
        { label: 'Temps sur la cible', value: pct(s.onTargetRate) },
        { label: 'Écart moyen', value: `${s.avgErrorDeg.toFixed(1)}°` },
        { label: 'Hors cible : en avance', value: pct(s.aheadRate) },
        { label: 'Hors cible : en retard', value: pct(s.behindRate) },
      ],
      diagnosis: diagnoseTracking(s),
    };
  }

  dispose(): void {
    this.engine.removeTarget(this.target);
  }

  /** Mouvement type « strafe » : surtout horizontal, avec un peu de vertical. */
  private changeDirection(t: number): void {
    const dir = Math.random() < 0.5 ? -1 : 1;
    this.velAz = dir * rand(18, 55);
    this.velEl = rand(-8, 8);
    this.lastChange = t;
    this.nextChange = t + rand(0.3, 1.2);
  }
}
