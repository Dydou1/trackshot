import { h } from '../dom';
import type { FinderPoint } from '../finder/finder';

const SVG_NS = 'http://www.w3.org/2000/svg';
const W = 640;
const H = 260;
const M = { top: 28, right: 24, bottom: 44, left: 44 };

function svg<K extends keyof SVGElementTagNameMap>(tag: K, attrs: Record<string, string | number>): SVGElementTagNameMap[K] {
  const el = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, String(v));
  return el;
}

function text(x: number, y: number, content: string, cls: string, anchor = 'middle'): SVGTextElement {
  const t = svg('text', { x, y, class: cls, 'text-anchor': anchor });
  t.textContent = content;
  return t;
}

export interface ScoreChartOptions {
  recommendedCm360: number;
  baseCm360: number;
  comfort: { min: number; max: number };
  /** Texte de la sensibilité équivalente dans le jeu choisi (pour l'infobulle). */
  formatSens: (cm360: number) => string;
}

const near = (a: number, b: number) => Math.abs(a - b) / b < 1e-6;

/**
 * Courbe « score selon le cm/360 » (une seule série) : points reliés, zone
 * confortable, étiquettes directes sur la valeur recommandée et l'actuelle,
 * infobulle au survol et au focus clavier.
 */
export function renderScoreChart(container: HTMLElement, points: FinderPoint[], o: ScoreChartOptions): void {
  const pts = [...points].sort((a, b) => a.cm360 - b.cm360);
  const xs = pts.map((p) => p.cm360);
  const pad = (Math.max(...xs) - Math.min(...xs)) * 0.06 || 1;
  const x0 = Math.min(...xs) - pad;
  const x1 = Math.max(...xs) + pad;
  const sx = (cm: number) => M.left + ((cm - x0) / (x1 - x0)) * (W - M.left - M.right);
  const sy = (score: number) => H - M.bottom - (score / 100) * (H - M.top - M.bottom);

  const root = svg('svg', { viewBox: `0 0 ${W} ${H}`, class: 'chart', role: 'img' });
  root.setAttribute('aria-label', 'Score selon le cm/360 testé (le tableau ci-dessous reprend les mêmes valeurs)');

  // Grille horizontale discrète + axe des scores.
  for (const v of [0, 50, 100]) {
    root.append(svg('line', { x1: M.left, x2: W - M.right, y1: sy(v), y2: sy(v), class: 'chart-grid' }));
    root.append(text(M.left - 8, sy(v) + 4, String(v), 'chart-axis', 'end'));
  }

  // Zone confortable (scores ≥ 95 % du meilleur).
  const bandX = sx(o.comfort.min) - 6;
  root.append(
    svg('rect', {
      x: bandX,
      y: M.top,
      width: Math.max(12, sx(o.comfort.max) - sx(o.comfort.min) + 12),
      height: H - M.top - M.bottom,
      rx: 4,
      class: 'chart-band',
    }),
  );

  // Axe des cm/360.
  for (const p of pts) root.append(text(sx(p.cm360), H - M.bottom + 18, p.cm360.toFixed(1), 'chart-axis'));
  root.append(text((M.left + W - M.right) / 2, H - 6, 'cm/360   (← plus rapide · plus lent →)', 'chart-axis'));

  // Courbe.
  root.append(
    svg('polyline', { points: pts.map((p) => `${sx(p.cm360)},${sy(p.score)}`).join(' '), class: 'chart-line' }),
  );

  const tooltip = h('div', { class: 'chart-tooltip' });
  tooltip.hidden = true;
  const showTip = (p: FinderPoint) => {
    tooltip.replaceChildren(
      h('strong', { text: `Score ${Math.round(p.score)}` }),
      h('span', { text: `${p.cm360.toFixed(1)} cm/360 · ${o.formatSens(p.cm360)}` }),
    );
    tooltip.style.left = `${(sx(p.cm360) / W) * 100}%`;
    tooltip.style.top = `${(sy(p.score) / H) * 100}%`;
    tooltip.hidden = false;
  };
  const hideTip = () => (tooltip.hidden = true);

  for (const p of pts) {
    const isReco = near(p.cm360, o.recommendedCm360);
    const isBase = near(p.cm360, o.baseCm360);
    const cx = sx(p.cm360);
    const cy = sy(p.score);
    root.append(svg('circle', { cx, cy, r: isReco ? 7 : 4, class: isReco ? 'chart-dot reco' : 'chart-dot' }));
    const label = isReco && isBase ? 'Recommandée (actuelle)' : isReco ? 'Recommandée' : isBase ? 'Actuelle' : '';
    if (label) root.append(text(cx, cy - 14, label, isReco ? 'chart-label strong' : 'chart-label'));

    // Zone de survol plus grande que le point, accessible au clavier.
    const hit = svg('circle', { cx, cy, r: 16, class: 'chart-hit', tabindex: 0 });
    hit.setAttribute('aria-label', `${p.cm360.toFixed(1)} cm/360 : score ${Math.round(p.score)}`);
    hit.addEventListener('pointerenter', () => showTip(p));
    hit.addEventListener('focus', () => showTip(p));
    hit.addEventListener('pointerleave', hideTip);
    hit.addEventListener('blur', hideTip);
    root.append(hit);
  }

  // Vue tableau : les mêmes valeurs, sans dépendre de la couleur ni du survol.
  const table = h('table', { class: 'table chart-table' }, [
    h('tr', {}, ['cm/360', 'Dans ton jeu', 'Score'].map((t) => h('th', { text: t }))),
    ...pts.map((p) =>
      h('tr', {}, [
        h('td', { text: p.cm360.toFixed(1) + (near(p.cm360, o.recommendedCm360) ? ' ★' : '') }),
        h('td', { text: o.formatSens(p.cm360) }),
        h('td', { text: String(Math.round(p.score)) }),
      ]),
    ),
  ]);

  container.replaceChildren(h('div', { class: 'chart-wrap' }, [root, tooltip]), table);
}
