import { angleBetween, wrapDeg } from '../math';

/**
 * Analyse du tracking (suivi d'une cible mobile).
 * Quand le viseur est hors de la cible, on regarde s'il est EN AVANCE (devant
 * la cible dans son sens de déplacement) ou EN RETARD (derrière).
 */
export interface TrackingSummary {
  onTargetRate: number;
  avgErrorDeg: number;
  aheadRate: number;
  behindRate: number;
}

/** Délai ignoré après un changement de direction (temps de réaction humain). */
const REACTION_GRACE_S = 0.25;

export class TrackingAnalyzer {
  private total = 0;
  private onTarget = 0;
  private errorSum = 0;
  private ahead = 0;
  private behind = 0;

  sample(
    dt: number,
    aimAz: number,
    aimEl: number,
    targetAz: number,
    targetEl: number,
    velAz: number,
    velEl: number,
    radiusDeg: number,
    sinceDirectionChange: number,
  ): boolean {
    const error = angleBetween(aimAz, aimEl, targetAz, targetEl);
    const on = error <= radiusDeg;
    this.total += dt;
    this.errorSum += error * dt;
    if (on) {
      this.onTarget += dt;
    } else if (sinceDirectionChange >= REACTION_GRACE_S && (velAz || velEl)) {
      const along = wrapDeg(aimAz - targetAz) * velAz + (aimEl - targetEl) * velEl;
      if (along > 0) this.ahead += dt;
      else this.behind += dt;
    }
    return on;
  }

  get onTargetRate(): number {
    return this.total ? this.onTarget / this.total : 0;
  }

  summary(): TrackingSummary {
    const off = this.ahead + this.behind;
    return {
      onTargetRate: this.onTargetRate,
      avgErrorDeg: this.total ? this.errorSum / this.total : 0,
      aheadRate: off ? this.ahead / off : 0,
      behindRate: off ? this.behind / off : 0,
    };
  }
}
