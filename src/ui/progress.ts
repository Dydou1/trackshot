import { $, h, show } from '../dom';
import { MODE_NAMES, type ModeId } from '../modes/types';
import {
  exportData,
  IMPORT_MAX_BYTES,
  ImportError,
  importData,
  loadHistory,
  type HistoryEntry,
  type HistoryMode,
  type Settings,
} from '../storage';
import { renderLineChart, type LinePoint } from './line-chart';

export interface ProgressDeps {
  /** Valeur dans le jeu choisi pour un cm/360 (ex. « 0.350 (Valorant) »). */
  formatSens: (cm360: number) => string;
  onImported: (settings: Settings) => void;
  onClose: () => void;
}

const HISTORY_NAMES: Record<HistoryMode, string> = { ...MODE_NAMES, finder: 'Assistant' };
const EXERCISES: ModeId[] = ['flick', 'precision', 'tracking'];

const dateLong = (iso: string) => new Date(iso).toLocaleString('fr-FR', { dateStyle: 'medium', timeStyle: 'short' });
const dateShort = (iso: string) => new Date(iso).toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit' });
const mean = (xs: number[]) => xs.reduce((s, x) => s + x, 0) / xs.length;

/** Liaison des boutons (une seule fois). */
export function initProgressPage(deps: ProgressDeps): void {
  const fileInput = $<HTMLInputElement>('progress-file');
  $('progress-close').addEventListener('click', () => deps.onClose());
  $('progress-export').addEventListener('click', () => {
    const blob = new Blob([exportData()], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = h('a');
    a.href = url;
    a.download = `trackshot-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    setMessage('Export téléchargé. Garde ce fichier pour retrouver tes données sur un autre navigateur ou PC.', 'balanced');
  });
  $('progress-import').addEventListener('click', () => fileInput.click());
  fileInput.addEventListener('change', () => {
    const file = fileInput.files?.[0];
    fileInput.value = ''; // permet de réimporter le même fichier
    if (!file) return;
    if (file.size > IMPORT_MAX_BYTES) {
      setMessage('Fichier trop volumineux (1 Mo maximum).', 'high');
      return;
    }
    file.text().then(
      (content) => {
        try {
          const r = importData(content);
          deps.onImported(r.settings);
          renderProgress(deps);
          setMessage(
            `Import réussi : ${r.added} session(s) ajoutée(s), ${r.ignored} ignorée(s) (invalides ou déjà présentes). Réglages restaurés.`,
            'balanced',
          );
        } catch (err) {
          setMessage(err instanceof ImportError ? err.message : 'Import impossible.', 'high');
        }
      },
      () => setMessage('Impossible de lire ce fichier.', 'high'),
    );
  });
}

function setMessage(text: string, verdict: string): void {
  const el = $('progress-message');
  el.className = `diagnosis ${verdict}`;
  el.replaceChildren(h('p', { text }));
  show(el, true);
}

function tile(label: string, value: string, detail = ''): HTMLElement {
  return h('div', { class: 'metric' }, [h('span', { text: label }), h('strong', { text: value }), h('small', { text: detail })]);
}

function chartCard(title: string, entries: HistoryEntry[], toPoint: (e: HistoryEntry) => LinePoint, zeroBased: boolean, summary: string): HTMLElement {
  const body = h('div');
  const card = h('div', { class: 'card' }, [h('h2', { text: title }), body, h('p', { class: 'note', text: summary })]);
  if (entries.length < 2) {
    body.append(h('p', { class: 'note', text: 'Joue au moins 2 sessions pour voir ta progression.' }));
  } else {
    renderLineChart(body, entries.map(toPoint), `${title} : évolution sur ${entries.length} sessions`, zeroBased);
  }
  return card;
}

/** Remplit la page à partir de l'historique (du plus ancien au plus récent). */
export function renderProgress(deps: ProgressDeps): void {
  const message = $('progress-message');
  show(message, false);
  const history = [...loadHistory()].reverse();
  const finder = history.filter((e) => e.mode === 'finder');
  const lastReco = finder.at(-1);

  $('progress-tiles').replaceChildren(
    tile('Sessions enregistrées', String(history.length)),
    tile('Assistant lancé', `${finder.length} fois`),
    tile(
      'Dernière recommandation',
      lastReco ? `${lastReco.cm360.toFixed(1)} cm/360` : '–',
      lastReco ? deps.formatSens(lastReco.cm360) : 'Lance l’assistant pour en obtenir une',
    ),
  );

  const charts: HTMLElement[] = EXERCISES.map((mode) => {
    const entries = history.filter((e) => e.mode === mode);
    const scores = entries.map((e) => e.score);
    const summary = entries.length
      ? `${entries.length} session(s) · meilleur score ${Math.max(...scores)} · moyenne des 5 dernières ${Math.round(mean(scores.slice(-5)))}`
      : 'Aucune session pour l’instant.';
    return chartCard(
      `${MODE_NAMES[mode]} : score`,
      entries,
      (e) => ({ y: e.score, valueText: String(e.score), detail: `${dateLong(e.date)} · ${e.cm360.toFixed(1)} cm/360`, axisLabel: dateShort(e.date) }),
      true,
      summary,
    );
  });
  charts.push(
    chartCard(
      'Sensibilité recommandée par l’assistant (cm/360)',
      finder,
      (e) => ({ y: e.cm360, valueText: `${e.cm360.toFixed(1)} cm`, detail: `${dateLong(e.date)} · ${deps.formatSens(e.cm360)}`, axisLabel: dateShort(e.date) }),
      false,
      finder.length >= 2
        ? 'Si les recommandations restent proches d’une fois sur l’autre, tu as trouvé ta sensibilité.'
        : 'Lance l’assistant plusieurs fois (des jours différents) pour vérifier que sa recommandation est stable.',
    ),
  );
  $('progress-charts').replaceChildren(...charts);

  const table = $('progress-table');
  table.replaceChildren(
    h('tr', {}, ['Date', 'Exercice', 'cm/360', 'Score'].map((t) => h('th', { text: t }))),
    ...[...history].reverse().map((e) =>
      h('tr', {}, [
        h('td', { text: dateLong(e.date) }),
        h('td', { text: HISTORY_NAMES[e.mode] }),
        h('td', { text: e.cm360.toFixed(1) }),
        h('td', { text: e.mode === 'finder' ? '–' : String(e.score) }),
      ]),
    ),
  );
  $('progress-table-count').textContent = `Voir toutes les sessions (${history.length})`;
}
