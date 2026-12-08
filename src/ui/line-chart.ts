import { h } from '../dom';

const SVG_NS = 'http://www.w3.org/2000/svg';
const W = 520;
const H = 190;
const M = { top: 24, right: 40, bottom: 30, left: 48 };

export interface LinePoint {
  y: number;
  /** Valeur affichée (infobulle, étiquette du dernier point). */
  valueText: string;
  /** Contexte affiché sous la valeur dans l'infobulle (ex. la date). */
  detail: string;
  /** Étiquette courte pour l'axe horizontal (premier et dernier point). */
  axisLabel: string;
}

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

/** Arrondit vers le haut à une valeur « ronde » (1, 2, 2,5, 5 × 10ⁿ). */
export function niceCeil(v: number): number {
  if (!(v > 0)) return 1;
  const p = 10 ** Math.floor(Math.log10(v));
  return ([1, 2, 2.5, 5, 10].find((m) => m * p >= v) ?? 10) * p;
}

/**
 * Courbe d'évolution d'une seule série (une session par point, dans l'ordre
 * chronologique). Pas de légende : le titre de la carte nomme la série.
 * `zeroBased` : axe vertical partant de 0 (scores) ou ajusté aux valeurs (cm/360).
 */
export function renderLineChart(container: HTMLElement, points: LinePoint[], ariaLabel: string, zeroBased = true): void {
  const ys = points.map((p) => p.y);
  const yMax = zeroBased ? niceCeil(Math.max(...ys) * 1.05) : Math.max(...ys) * 1.08;
  const yMin = zeroBased ? 0 : Math.min(...ys) * 0.92;
  const span = yMax - yMin || 1;
  const n = points.length;
  const sx = (i: number) => (n === 1 ? (M.left + W - M.right) / 2 : M.left + (i / (n - 1)) * (W - M.left - M.right));
  const sy = (y: number) => H - M.bottom - ((y - yMin) / span) * (H - M.top - M.bottom);
  const fmt = (v: number) => (zeroBased ? String(Math.round(v)) : v.toFixed(1));

  const root = svg('svg', { viewBox: `0 0 ${W} ${H}`, class: 'chart', role: 'img' });
  root.setAttribute('aria-label', ariaLabel);
  for (const v of [yMin, (yMin + yMax) / 2, yMax]) {
    root.append(svg('line', { x1: M.left, x2: W - M.right, y1: sy(v), y2: sy(v), class: 'chart-grid' }));
    root.append(text(M.left - 8, sy(v) + 4, fmt(v), 'chart-axis', 'end'));
  }
  root.append(text(sx(0), H - 8, points[0].axisLabel, 'chart-axis', n === 1 ? 'middle' : 'start'));
  if (n > 1) root.append(text(sx(n - 1), H - 8, points[n - 1].axisLabel, 'chart-axis', 'end'));

  if (n > 1) root.append(svg('polyline', { points: points.map((p, i) => `${sx(i)},${sy(p.y)}`).join(' '), class: 'chart-line' }));

  const tooltip = h('div', { class: 'chart-tooltip' });
  tooltip.hidden = true;
  points.forEach((p, i) => {
    const cx = sx(i);
    const cy = sy(p.y);
    root.append(svg('circle', { cx, cy, r: 4, class: 'chart-dot' }));
    const hit = svg('circle', { cx, cy, r: 14, class: 'chart-hit', tabindex: 0 });
    hit.setAttribute('aria-label', `${p.detail} : ${p.valueText}`);
    const showTip = () => {
      tooltip.replaceChildren(h('strong', { text: p.valueText }), h('span', { text: p.detail }));
      tooltip.style.left = `${(cx / W) * 100}%`;
      tooltip.style.top = `${(cy / H) * 100}%`;
      tooltip.hidden = false;
    };
    const hideTip = () => (tooltip.hidden = true);
    hit.addEventListener('pointerenter', showTip);
    hit.addEventListener('focus', showTip);
    hit.addEventListener('pointerleave', hideTip);
    hit.addEventListener('blur', hideTip);
    root.append(hit);
  });
  // Étiquette directe sélective : la dernière valeur seulement.
  const last = points[n - 1];
  root.append(text(sx(n - 1), sy(last.y) - 12, last.valueText, 'chart-label strong', n === 1 ? 'middle' : 'end'));

  container.replaceChildren(h('div', { class: 'chart-wrap' }, [root, tooltip]));
}
