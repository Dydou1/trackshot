import { $, h } from '../dom';
import type { Confidence, FinderResult } from '../finder/finder';
import { cm360ToInput, convertAll, type Game } from '../games';
import { renderScoreChart } from './chart';

const CONFIDENCE: Record<Confidence, { label: string; detail: string }> = {
  high: { label: 'Confiance élevée', detail: 'Le résultat est net et a été confirmé en duel.' },
  medium: {
    label: 'Confiance moyenne',
    detail: 'Le résultat est probable : refais l’assistant un autre jour pour le confirmer.',
  },
  low: {
    label: 'Confiance faible',
    detail:
      'Les écarts de score sont très faibles : la sensibilité influence peu tes résultats. Garde celle qui te paraît la plus confortable.',
  },
};

/** Valeur à saisir dans le jeu choisi, formatée avec son unité. */
export function formatGameSens(game: Game, cm360: number, dpi: number): string {
  if (!game.yaw) return `${cm360.toFixed(1)} cm/360`;
  const v = cm360ToInput(game, cm360, dpi).toFixed(game.decimals + 1);
  return game.unit ? `${v} ${game.unit}` : v;
}

export function renderFinderResults(r: FinderResult, game: Game, dpi: number): void {
  const change = (r.recommendedFactor - 1) * 100;
  const sens = formatGameSens(game, r.recommendedCm360, dpi);

  $('finder-cm360').textContent = `${r.recommendedCm360.toFixed(1)} cm`;
  $('finder-sens').textContent = game.yaw ? `soit ${sens} dans ${game.name} à ${dpi} DPI` : '';

  const conf = CONFIDENCE[r.confidence];
  const badge = $('finder-confidence');
  badge.textContent = conf.label;
  badge.className = `badge ${r.confidence}`;

  const title = r.lowData
    ? 'Pas assez de données pour conclure'
    : Math.abs(change) < 3
      ? 'Ta sensibilité actuelle est déjà la bonne'
      : change > 0
        ? `Monte ta sensibilité d'environ ${Math.round(change)} %`
        : `Baisse ta sensibilité d'environ ${Math.round(-change)} %`;
  const details = r.lowData
    ? [
        "Tu n'as presque rien touché pendant les essais. Garde ta sensibilité actuelle et relance l'assistant en jouant chaque essai à fond.",
      ]
    : [conf.detail];
  if (r.duel && !r.lowData) {
    details.push(
      `Duel final : ${Math.round(r.duel.candidate)} points pour la meilleure valeur, ${Math.round(r.duel.base)} pour ta sensibilité actuelle.`,
    );
  }
  $('finder-message').replaceChildren(h('strong', { text: title }), ...details.map((d) => h('p', { text: d })));

  renderScoreChart($('finder-chart'), r.points, {
    recommendedCm360: r.recommendedCm360,
    baseCm360: r.baseCm360,
    comfort: r.comfortCm360,
    formatSens: (cm) => formatGameSens(game, cm, dpi),
  });
  const { min, max } = r.comfortCm360;
  $('finder-range').textContent = r.lowData
    ? 'Pas de zone confortable fiable : les scores sont trop faibles pour être comparés.'
    : max - min < 0.05
      ? `Zone ombrée : seule la valeur ${min.toFixed(1)} cm/360 se démarque nettement des autres.`
      : `Zone ombrée (confortable) : de ${min.toFixed(1)} à ${max.toFixed(1)} cm/360. ` +
        'Toute valeur dans cette zone donne des résultats proches du meilleur.';

  $('finder-conversions').replaceChildren(
    ...convertAll(r.recommendedCm360, dpi).map((c) => h('tr', {}, [h('td', { text: c.game.name }), h('td', { text: c.text })])),
  );
}
