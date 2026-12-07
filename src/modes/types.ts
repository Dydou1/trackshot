import type { Diagnosis } from '../analysis/diagnosis';

export type ModeId = 'flick' | 'precision' | 'tracking';

export const MODE_NAMES: Record<ModeId, string> = {
  flick: 'Flick',
  precision: 'Micro-précision',
  tracking: 'Tracking',
};
export type ShotResult = 'hit' | 'miss' | null;

export interface Metric {
  label: string;
  value: string;
}

export interface ModeResult {
  mode: ModeId;
  modeName: string;
  score: number;
  metrics: Metric[];
  diagnosis: Diagnosis;
}

/** Un exercice. Le temps `t` est l'horloge de jeu (s), figée pendant les pauses. */
export interface GameMode {
  readonly id: ModeId;
  readonly name: string;
  start(t: number): void;
  update(t: number, dt: number): void;
  shoot(t: number): ShotResult;
  timeLeft(t: number): number;
  hud(): string;
  result(): ModeResult;
  dispose(): void;
}

export const SESSION_DURATION_S = 30;

export const pct = (r: number) => `${Math.round(r * 100)} %`;
