import type { Engine } from '../engine/engine';
import { FLICK_CONFIG, FlickMode, PRECISION_CONFIG } from './flick';
import { TrackingMode } from './tracking';
import type { GameMode, ModeId } from './types';

export function createMode(id: ModeId, engine: Engine, durationS: number): GameMode {
  switch (id) {
    case 'flick':
      return new FlickMode(engine, FLICK_CONFIG, durationS);
    case 'precision':
      return new FlickMode(engine, PRECISION_CONFIG, durationS);
    case 'tracking':
      return new TrackingMode(engine, durationS);
  }
}
