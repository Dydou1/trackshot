import type { FlickSummary } from './flick';
import type { TrackingSummary } from './tracking';

export type Verdict = 'high' | 'low' | 'balanced' | 'unknown';

export interface Diagnosis {
  verdict: Verdict;
  title: string;
  message: string;
  /** Multiplicateur à appliquer au cm/360 pour le prochain essai (>1 = plus lent). */
  cm360Factor: number;
}

const STEP = 1.1;

const UNKNOWN: Diagnosis = {
  verdict: 'unknown',
  title: 'Pas assez de données',
  message: 'Refais une session complète pour obtenir une analyse fiable.',
  cm360Factor: 1,
};

export function diagnoseFlick(s: FlickSummary): Diagnosis {
  if (s.hits < 8) return UNKNOWN;
  if (s.overshootRate > 0.35 && s.overshootRate > s.undershootRate) {
    return {
      verdict: 'high',
      title: 'Sensibilité probablement trop haute',
      message:
        'Tu dépasses souvent la cible avant de revenir dessus. Essaie une sensibilité environ 10 % plus basse.',
      cm360Factor: STEP,
    };
  }
  if (s.undershootRate > 0.5 && s.undershootRate > 2 * s.overshootRate) {
    return {
      verdict: 'low',
      title: 'Sensibilité probablement trop basse',
      message:
        "Tu t'arrêtes souvent avant la cible et tu dois corriger. Essaie une sensibilité environ 10 % plus haute.",
      cm360Factor: 1 / STEP,
    };
  }
  return {
    verdict: 'balanced',
    title: 'Sensibilité équilibrée',
    message:
      'Tes flicks ne penchent ni vers le dépassement ni vers le trop court. Refais quelques sessions pour confirmer.',
    cm360Factor: 1,
  };
}

export function diagnoseTracking(s: TrackingSummary): Diagnosis {
  if (s.aheadRate + s.behindRate === 0) return UNKNOWN;
  if (s.aheadRate > 0.6) {
    return {
      verdict: 'high',
      title: 'Sensibilité probablement trop haute',
      message:
        'Quand tu perds la cible, tu passes souvent devant elle. Essaie une sensibilité environ 10 % plus basse.',
      cm360Factor: STEP,
    };
  }
  if (s.behindRate > 0.75) {
    return {
      verdict: 'low',
      title: 'Sensibilité probablement trop basse',
      message:
        'Tu restes souvent derrière la cible sans réussir à la rattraper. Essaie une sensibilité environ 10 % plus haute.',
      cm360Factor: 1 / STEP,
    };
  }
  return {
    verdict: 'balanced',
    title: 'Sensibilité équilibrée',
    message: 'Tu suis la cible sans tendance marquée. Refais quelques sessions pour confirmer.',
    cm360Factor: 1,
  };
}
