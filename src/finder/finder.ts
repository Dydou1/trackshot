import type { ModeId } from '../modes/types';

/**
 * Assistant « Trouve ta sensibilité ».
 *
 * Déroulé :
 *  1. Échauffement   : un essai à ta sensibilité, non compté.
 *  2. Exploration    : 5 sensibilités autour de la tienne, dans un ordre aléatoire.
 *  3. Affinage       : jusqu'à 3 essais entre les meilleures valeurs (dichotomie).
 *  4. Confirmation   : duel « meilleure valeur » contre « ta sensibilité », dans
 *                      l'ordre A-B-B-A pour compenser la fatigue et l'apprentissage.
 *
 * Les sensibilités sont exprimées par un « facteur » relatif à ta sensibilité
 * de départ : 1,15 = 15 % plus rapide. cm/360 = cm/360 de départ ÷ facteur.
 *
 * Ce module ne fait aucun affichage : il est entièrement testable.
 */
export type FinderPhase = 'warmup' | 'explore' | 'refine' | 'confirm';
export type Confidence = 'high' | 'medium' | 'low';

/** Chaque essai enchaîne ces exercices. */
export const FINDER_SEGMENTS: readonly ModeId[] = ['flick', 'precision', 'tracking'];
export const SEGMENT_DURATION_S = 10;

export const PHASE_LABELS: Record<FinderPhase, string> = {
  warmup: 'Échauffement (non compté)',
  explore: 'Exploration',
  refine: 'Affinage',
  confirm: 'Duel final',
};

const EXPLORE_FACTORS = [0.7, 0.85, 1, 1.15, 1.3];
const MAX_REFINE = 3;
/** Écart minimal entre deux sensibilités testées (3 %). */
const MIN_STEP = 1.03;
/** Pas utilisé pour sortir de la plage quand le meilleur score est au bord. */
const EDGE_STEP = 1.15;
const FACTOR_MIN = 0.5;
const FACTOR_MAX = 2;

/** Nombre maximal d'essais (pour l'affichage de la progression). */
export const MAX_TRIALS = 1 + EXPLORE_FACTORS.length + MAX_REFINE + 4;

export interface FinderTrial {
  index: number;
  phase: FinderPhase;
  factor: number;
  cm360: number;
}

/** Score brut de chaque exercice de l'essai (plus c'est haut, mieux c'est). */
export type TrialScores = Partial<Record<ModeId, number>>;

export interface FinderPoint {
  factor: number;
  cm360: number;
  /** Score composite 0–100 (100 = meilleur résultat de la session sur chaque exercice). */
  score: number;
}

export interface FinderResult {
  baseCm360: number;
  recommendedFactor: number;
  recommendedCm360: number;
  confidence: Confidence;
  /** Sensibilités testées en exploration et affinage, triées par facteur. */
  points: FinderPoint[];
  /** Plage « confortable » : scores ≥ 95 % du meilleur (en cm/360). */
  comfortCm360: { min: number; max: number };
  /** Scores moyens du duel final, s'il a eu lieu. */
  duel: { candidate: number; base: number } | null;
  /** Presque rien n'a été réussi : impossible de conclure, on garde la sensibilité de départ. */
  lowData: boolean;
}

interface Recorded {
  trial: FinderTrial;
  scores: TrialScores;
}

const sameFactor = (a: number, b: number) => Math.abs(Math.log(a / b)) < 1e-9;
const mean = (xs: number[]) => (xs.length ? xs.reduce((s, x) => s + x, 0) / xs.length : 0);

/** Meilleur point d'une liste (même objet que dans la liste, pour pouvoir utiliser indexOf). */
function bestOf(points: FinderPoint[]): FinderPoint | undefined {
  return points.length ? points.reduce((a, b) => (b.score > a.score ? b : a)) : undefined;
}

function shuffle<T>(items: readonly T[], rng: () => number): T[] {
  const a = [...items];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

export class SensitivityFinder {
  private readonly queue: { phase: FinderPhase; factor: number }[] = [];
  private readonly records: Recorded[] = [];
  private pending: FinderTrial | null = null;
  private refineCount = 0;
  private confirmPlanned = false;
  private count = 0;

  constructor(
    readonly baseCm360: number,
    rng: () => number = Math.random,
  ) {
    if (!(baseCm360 > 0) || !Number.isFinite(baseCm360)) throw new RangeError('cm/360 de départ invalide');
    this.queue.push({ phase: 'warmup', factor: 1 });
    for (const factor of shuffle(EXPLORE_FACTORS, rng)) this.queue.push({ phase: 'explore', factor });
  }

  /** Essai suivant à jouer, ou null quand l'assistant a terminé. */
  next(): FinderTrial | null {
    if (this.pending) return this.pending;
    if (this.queue.length === 0) this.plan();
    const item = this.queue.shift();
    if (!item) return null;
    this.pending = {
      index: ++this.count,
      phase: item.phase,
      factor: item.factor,
      cm360: this.baseCm360 / item.factor,
    };
    return this.pending;
  }

  /** Enregistre les scores de l'essai renvoyé par next(). */
  record(trial: FinderTrial, scores: TrialScores): void {
    if (trial !== this.pending) throw new Error("Cet essai n'est pas celui en cours");
    this.records.push({ trial, scores });
    this.pending = null;
  }

  get finished(): boolean {
    return this.pending === null && this.queue.length === 0 && this.confirmPlanned;
  }

  result(): FinderResult {
    const points = this.points();
    if (points.length === 0) throw new Error("L'assistant n'a encore aucun résultat");
    const best = bestOf(points)!;
    const confirm = this.records.filter((r) => r.trial.phase === 'confirm');

    let recommendedFactor = best.factor;
    let confidence: Confidence;
    let duel: FinderResult['duel'] = null;

    if (confirm.length > 0) {
      const scoresOf = (f: number) => confirm.filter((r) => sameFactor(r.trial.factor, f)).map((r) => this.composite(r));
      const cand = scoresOf(best.factor);
      const base = scoresOf(1);
      duel = { candidate: mean(cand), base: mean(base) };
      const candidateWins = duel.candidate > duel.base;
      recommendedFactor = candidateWins ? best.factor : 1;
      const margin = Math.abs(duel.candidate - duel.base) / Math.max(duel.candidate, duel.base, 1e-9);
      // Ordre A-B-B-A : la manche k oppose cand[k] et base[k].
      const roundsWon = [0, 1].filter((k) => cand[k] !== undefined && base[k] !== undefined && cand[k] > base[k] === candidateWins).length;
      confidence = margin < 0.02 ? 'low' : roundsWon === 2 && margin >= 0.05 ? 'high' : 'medium';
    } else {
      const second = Math.max(0, ...points.filter((p) => p !== best).map((p) => p.score));
      const margin = best.score > 0 ? (best.score - second) / best.score : 0;
      confidence = margin >= 0.05 ? 'high' : margin >= 0.02 ? 'medium' : 'low';
    }

    // Si moins de 2 exercices sur 3 ont donné le moindre point, les écarts ne veulent rien dire.
    const scored = this.records.filter((r) => r.trial.phase !== 'warmup');
    const activeSegments = FINDER_SEGMENTS.filter((seg) => scored.some((r) => (r.scores[seg] ?? 0) > 0)).length;
    const lowData = activeSegments < 2;
    if (lowData) {
      recommendedFactor = 1;
      confidence = 'low';
    }

    const comfortable = points.filter((p) => p.score >= best.score * 0.95);
    return {
      baseCm360: this.baseCm360,
      recommendedFactor,
      recommendedCm360: this.baseCm360 / recommendedFactor,
      confidence,
      points,
      comfortCm360: {
        min: Math.min(...comfortable.map((p) => p.cm360)),
        max: Math.max(...comfortable.map((p) => p.cm360)),
      },
      duel,
      lowData,
    };
  }

  /** Décide des essais suivants quand la file est vide. */
  private plan(): void {
    if (this.confirmPlanned) return;
    if (this.refineCount < MAX_REFINE) {
      const factor = this.nextRefineFactor();
      if (factor !== null) {
        this.refineCount++;
        this.queue.push({ phase: 'refine', factor });
        return;
      }
    }
    this.confirmPlanned = true;
    const best = bestOf(this.points());
    // Duel seulement si la meilleure valeur diffère vraiment de la sensibilité de départ.
    if (best && Math.abs(Math.log(best.factor)) >= Math.log(MIN_STEP)) {
      for (const factor of [best.factor, 1, 1, best.factor]) this.queue.push({ phase: 'confirm', factor });
    }
  }

  private nextRefineFactor(): number | null {
    const pts = this.points();
    const best = bestOf(pts);
    if (!best) return null;
    const i = pts.indexOf(best);
    let candidate: number;
    if (i === 0 && best.factor / EDGE_STEP >= FACTOR_MIN) {
      candidate = best.factor / EDGE_STEP; // le meilleur est le plus lent testé : on va plus loin
    } else if (i === pts.length - 1 && best.factor * EDGE_STEP <= FACTOR_MAX) {
      candidate = best.factor * EDGE_STEP; // le meilleur est le plus rapide testé : on va plus loin
    } else {
      const left = pts[i - 1];
      const right = pts[i + 1];
      const neighbor = !left ? right : !right ? left : left.score >= right.score ? left : right;
      if (!neighbor) return null;
      candidate = Math.sqrt(best.factor * neighbor.factor); // milieu (en échelle logarithmique)
    }
    const tooClose = pts.some((p) => Math.abs(Math.log(candidate / p.factor)) < Math.log(MIN_STEP));
    return tooClose ? null : candidate;
  }

  /** Essais d'exploration et d'affinage, regroupés par sensibilité. */
  private points(): FinderPoint[] {
    const groups = new Map<number, number[]>();
    for (const r of this.records) {
      if (r.trial.phase !== 'explore' && r.trial.phase !== 'refine') continue;
      const key = [...groups.keys()].find((f) => sameFactor(f, r.trial.factor)) ?? r.trial.factor;
      groups.set(key, [...(groups.get(key) ?? []), this.composite(r)]);
    }
    return [...groups.entries()]
      .map(([factor, scores]) => ({ factor, cm360: this.baseCm360 / factor, score: mean(scores) }))
      .sort((a, b) => a.factor - b.factor);
  }

  /**
   * Score composite 0–100 d'un essai : pour chaque exercice, score divisé par
   * le meilleur score obtenu sur cet exercice pendant la session, puis moyenne.
   * Ainsi chaque exercice pèse autant, quelle que soit son échelle de points.
   */
  private composite(r: Recorded): number {
    const scored = this.records.filter((x) => x.trial.phase !== 'warmup');
    const ratios: number[] = [];
    for (const seg of FINDER_SEGMENTS) {
      const max = Math.max(0, ...scored.map((x) => x.scores[seg] ?? 0));
      if (max > 0) ratios.push((r.scores[seg] ?? 0) / max);
    }
    return mean(ratios) * 100;
  }
}
