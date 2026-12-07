/**
 * Analyse des « glissés » de souris pour les outils matériels.
 *
 * Un glissé = clic maintenu, déplacement d'un repère à l'autre sur le tapis,
 * relâchement. On en mesure la distance en counts (pas du capteur) et la durée.
 */
export interface Stroke {
  /** Distance nette parcourue, en counts. */
  counts: number;
  /** Durée entre le premier et le dernier mouvement (s). */
  durationS: number;
}

export type StrokeKind = 'dpi' | 'slow' | 'fast';

/** Contraintes de durée de chaque type de glissé. */
export const STROKE_RULES: Record<StrokeKind, { minS: number; maxS: number }> = {
  dpi: { minS: 0.4, maxS: Infinity },
  slow: { minS: 1.0, maxS: Infinity },
  fast: { minS: 0.03, maxS: 0.35 },
};
const MIN_COUNTS = 100;

const fmt = (s: number) => s.toFixed(2).replace('.', ',');

/** Message d'erreur en français si le glissé n'est pas exploitable, sinon null. */
export function validateStroke(s: Stroke, kind: StrokeKind): string | null {
  if (s.counts < MIN_COUNTS) return 'Déplacement trop court : va bien d’un repère à l’autre.';
  const { minS, maxS } = STROKE_RULES[kind];
  if (s.durationS < minS) {
    return kind === 'fast'
      ? 'Mouvement trop bref pour être mesuré : recommence.'
      : `Trop rapide : ce mouvement doit durer au moins ${fmt(minS)} s (mesuré : ${fmt(s.durationS)} s).`;
  }
  if (s.durationS > maxS) {
    return `Pas assez rapide : ce mouvement doit durer moins de ${fmt(maxS)} s (mesuré : ${fmt(s.durationS)} s).`;
  }
  return null;
}

export function median(xs: number[]): number {
  if (!xs.length) return 0;
  const a = [...xs].sort((x, y) => x - y);
  const m = Math.floor(a.length / 2);
  return a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2;
}

/** Écart relatif entre la plus grande et la plus petite valeur, rapporté à la médiane. */
export function spread(xs: number[]): number {
  const m = median(xs);
  return m > 0 ? (Math.max(...xs) - Math.min(...xs)) / m : 0;
}

// ---------------------------------------------------------------- DPI

export interface DpiResult {
  /** DPI mesuré (médiane des glissés). */
  dpi: number;
  perStroke: number[];
  spread: number;
  /** Mesures cohérentes entre elles (écart ≤ 5 %). */
  reliable: boolean;
}

export const DPI_MAX_SPREAD = 0.05;

export function measureDpi(strokes: Stroke[], distanceCm: number): DpiResult {
  if (!(distanceCm > 0) || strokes.length === 0) throw new RangeError('Mesure impossible');
  const inches = distanceCm / 2.54;
  const perStroke = strokes.map((s) => s.counts / inches);
  const sp = spread(perStroke);
  return { dpi: median(perStroke), perStroke, spread: sp, reliable: sp <= DPI_MAX_SPREAD };
}

/**
 * L'écart entre DPI mesuré et annoncé correspond-il à la mise à l'échelle
 * de l'écran (125 %, 150 %…) ? Dans ce cas il vient du navigateur, pas de la souris.
 */
export function matchesDisplayScaling(measured: number, declared: number, devicePixelRatio: number): boolean {
  if (!(devicePixelRatio > 1.01) || !(declared > 0)) return false;
  const ratio = measured / declared;
  return [devicePixelRatio, 1 / devicePixelRatio].some((r) => Math.abs(ratio / r - 1) <= 0.03);
}

// ---------------------------------------------------------------- accélération

export type AccelVerdict = 'none' | 'acceleration' | 'deceleration' | 'uncertain';
export type UncertainReason = 'speed' | 'irregular' | 'borderline';

export interface AccelResult {
  verdict: AccelVerdict;
  reason?: UncertainReason;
  /** Distance en counts des glissés rapides ÷ glissés lents (1 = aucune accélération). */
  ratio: number;
  /** Vitesse des glissés rapides ÷ glissés lents. */
  speedRatio: number;
  spread: number;
}

/** Écart toléré (geste humain imprécis) et seuil au-delà duquel l'accélération est certaine. */
const ACCEL_NONE = 0.04;
const ACCEL_SURE = 0.08;
const ACCEL_OBVIOUS = 0.15;
const MAX_SPREAD = 0.06;
const MIN_SPEED_RATIO = 3;

export function detectAcceleration(slow: Stroke[], fast: Stroke[]): AccelResult {
  if (!slow.length || !fast.length) throw new RangeError('Mesure impossible');
  const speed = (s: Stroke) => s.counts / Math.max(s.durationS, 1e-3);
  const ratio = median(fast.map((s) => s.counts)) / median(slow.map((s) => s.counts));
  const speedRatio = median(fast.map(speed)) / median(slow.map(speed));
  const sp = Math.max(spread(slow.map((s) => s.counts)), spread(fast.map((s) => s.counts)));
  const base = { ratio, speedRatio, spread: sp };
  const dev = ratio - 1;
  const direction: AccelVerdict = dev > 0 ? 'acceleration' : 'deceleration';

  if (speedRatio < MIN_SPEED_RATIO) return { ...base, verdict: 'uncertain', reason: 'speed' };
  if (Math.abs(dev) > ACCEL_OBVIOUS) return { ...base, verdict: direction };
  if (sp > MAX_SPREAD) return { ...base, verdict: 'uncertain', reason: 'irregular' };
  if (Math.abs(dev) <= ACCEL_NONE) return { ...base, verdict: 'none' };
  if (Math.abs(dev) <= ACCEL_SURE) return { ...base, verdict: 'uncertain', reason: 'borderline' };
  return { ...base, verdict: direction };
}
