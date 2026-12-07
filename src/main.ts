import './style.css';
import { $, h, show } from './dom';
import { Engine } from './engine/engine';
import { FINDER_SEGMENTS, MAX_TRIALS, PHASE_LABELS, SEGMENT_DURATION_S, SensitivityFinder, type FinderResult, type FinderTrial } from './finder/finder';
import { cm360ToInput, convertAll, GAMES, getGame, inputToCm360 } from './games';
import { createMode } from './modes/factory';
import { MODE_NAMES, SESSION_DURATION_S, type GameMode, type ModeId, type ModeResult } from './modes/types';
import { isPositiveNumber } from './sens';
import { Sfx } from './sfx';
import { loadHistory, loadSettings, pushHistory, saveSettings, type HistoryMode, type Settings } from './storage';
import { formatGameSens, renderFinderResults } from './ui/finder-results';
import { initProgressPage, renderProgress } from './ui/progress';
import { HardwareTools, type ToolKind } from './tools/tools-ui';

type State = 'menu' | 'ready' | 'countdown' | 'running' | 'paused' | 'results' | 'finder-results' | 'tool' | 'progress';
type SessionKind = ModeId | 'finder';

/** Un essai = une sensibilité + un enchaînement d'exercices. */
interface Segment {
  modeId: ModeId;
  durationS: number;
}
interface PlannedTrial {
  cm360: number;
  segments: Segment[];
  label: string;
  finderTrial?: FinderTrial;
}

const COUNTDOWN_S = 3;
const SEGMENT_GAP_S = 1.5;
const HISTORY_NAMES: Record<HistoryMode, string> = { ...MODE_NAMES, finder: 'Assistant' };
const VERDICT_LABELS = { high: 'Trop haute', low: 'Trop basse', balanced: 'Équilibrée', unknown: '–' };

// ---------------------------------------------------------------- éléments
const canvas = $<HTMLCanvasElement>('view');
const crosshair = $('crosshair');
const screens = {
  menu: $('menu'),
  ready: $('ready'),
  paused: $('paused'),
  results: $('results'),
  finderResults: $('finder-results'),
  tool: $('tool'),
  progress: $('progress'),
};
const hud = $('hud');
const hudTime = $('hud-time');
const hudInfo = $('hud-info');
const hudLabel = $('hud-label');
const countdownEl = $('countdown');
const countdownNum = $('countdown-num');
const countdownLabel = $('countdown-label');

const gameSelect = $<HTMLSelectElement>('game');
const valueInput = $<HTMLInputElement>('value');
const dpiInput = $<HTMLInputElement>('dpi');
const fovInput = $<HTMLInputElement>('fov');

/** Évite de réécrire le DOM à chaque image quand le texte n'a pas changé. */
function setText(el: HTMLElement, value: string): void {
  if (el.textContent !== value) el.textContent = value;
}

// ---------------------------------------------------------------- état
const engine = new Engine(canvas);
const sfx = new Sfx();
const settings: Settings = loadSettings();
let state: State = 'menu';
let pausedFrom: 'countdown' | 'running' = 'running';
let sessionKind: SessionKind = 'flick';
let finder: SensitivityFinder | null = null;
let trial: PlannedTrial | null = null;
let segmentIndex = 0;
let segmentResults: ModeResult[] = [];
let mode: GameMode | null = null;
let clock = 0;
let countdownEnd = 0;
let lastResult: ModeResult | null = null;
let lastFinderResult: FinderResult | null = null;

function currentCm360(): number {
  return inputToCm360(getGame(settings.gameId), settings.value, settings.dpi);
}

function settingsValid(): boolean {
  return isPositiveNumber(settings.value) && isPositiveNumber(settings.dpi) && isPositiveNumber(settings.fov);
}

function setState(next: State): void {
  state = next;
  show(screens.menu, next === 'menu');
  show(screens.ready, next === 'ready');
  show(screens.paused, next === 'paused');
  show(screens.results, next === 'results');
  show(screens.finderResults, next === 'finder-results');
  show(screens.tool, next === 'tool');
  show(screens.progress, next === 'progress');
  show(hud, next === 'countdown' || next === 'running');
  show(countdownEl, next === 'countdown');
}

// ---------------------------------------------------------------- menu
function initMenu(): void {
  for (const g of GAMES) gameSelect.append(new Option(g.name, g.id));
  gameSelect.value = getGame(settings.gameId).id;
  valueInput.value = String(settings.value);
  dpiInput.value = String(settings.dpi);
  fovInput.value = String(settings.fov);

  $('settings').addEventListener('submit', (e) => e.preventDefault());
  gameSelect.addEventListener('change', () => {
    // On garde le même cm/360 en changeant de jeu de référence.
    const cm360 = currentCm360();
    settings.gameId = gameSelect.value;
    const game = getGame(settings.gameId);
    if (settingsValid()) {
      settings.value = Number(cm360ToInput(game, cm360, settings.dpi).toFixed(game.decimals + 1));
      valueInput.value = String(settings.value);
    }
    if (game.fov) {
      settings.fov = game.fov;
      fovInput.value = String(game.fov);
    }
    onSettingsChange();
  });
  for (const input of [valueInput, dpiInput, fovInput]) {
    input.addEventListener('input', () => {
      settings.value = valueInput.valueAsNumber;
      settings.dpi = dpiInput.valueAsNumber;
      settings.fov = fovInput.valueAsNumber;
      onSettingsChange();
    });
  }
  document.querySelectorAll<HTMLButtonElement>('button[data-mode]').forEach((btn) => {
    btn.addEventListener('click', () => prepare(btn.dataset.mode as SessionKind));
  });
  document.querySelectorAll<HTMLButtonElement>('button[data-tool]').forEach((btn) => {
    btn.addEventListener('click', () => openTool(btn.dataset.tool as ToolKind));
  });
  $('open-progress').addEventListener('click', openProgress);

  onSettingsChange();
  renderHistory();
}

function onSettingsChange(): void {
  const game = getGame(settings.gameId);
  $('value-label').textContent = game.inputLabel;
  $('game-note').textContent = game.note ?? '';
  $('fov-note').textContent = game.fovNote ?? '';

  const valid = settingsValid();
  document.querySelectorAll<HTMLButtonElement>('button[data-mode]').forEach((b) => (b.disabled = !valid));
  const table = $('conversions');
  table.replaceChildren();
  if (!valid) {
    $('cm360').textContent = '–';
    return;
  }
  saveSettings(settings);
  const cm360 = currentCm360();
  $('cm360').textContent = `${cm360.toFixed(1)} cm`;
  for (const c of convertAll(cm360, settings.dpi)) {
    table.append(h('tr', {}, [h('td', { text: c.game.name }), h('td', { text: c.text })]));
  }
}

function renderHistory(): void {
  const entries = loadHistory().slice(0, 8);
  show($('history-empty'), entries.length === 0);
  const table = $('history');
  show(table, entries.length > 0);
  table.replaceChildren(
    h('tr', {}, ['Date', 'Exercice', 'cm/360', 'Score', 'Sensibilité'].map((t) => h('th', { text: t }))),
  );
  for (const e of entries) {
    const isFinder = e.mode === 'finder';
    table.append(
      h('tr', {}, [
        h('td', { text: new Date(e.date).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' }) }),
        h('td', { text: HISTORY_NAMES[e.mode] }),
        h('td', { text: e.cm360.toFixed(1) }),
        h('td', { text: isFinder ? '–' : String(e.score) }),
        h('td', { text: isFinder ? 'Recommandée' : VERDICT_LABELS[e.verdict] }),
      ]),
    );
  }
}

// ---------------------------------------------------------------- session
function prepare(kind: SessionKind): void {
  if (!settingsValid()) return;
  sessionKind = kind;
  finder = kind === 'finder' ? new SensitivityFinder(currentCm360()) : null;
  engine.setHorizontalFov(settings.fov);
  if (finder) {
    $('ready-title').textContent = 'Assistant de sensibilité';
    $('ready-text').textContent =
      `Jusqu'à ${MAX_TRIALS} essais de 30 s (flick, micro-précision, tracking), soit environ 8 minutes. ` +
      'Les sensibilités testées sont masquées : joue naturellement et donne ton maximum à chaque essai.';
  } else {
    $('ready-title').textContent = `${MODE_NAMES[kind as ModeId]} · ${currentCm360().toFixed(1)} cm/360`;
    $('ready-text').textContent = 'Session de 30 secondes.';
  }
  $('ready-error').textContent = '';
  setState('ready');
}

/** Essai suivant : celui de l'assistant, ou l'unique essai d'un exercice simple. */
function planTrial(): PlannedTrial | null {
  if (!finder) {
    const id = sessionKind as ModeId;
    return { cm360: currentCm360(), segments: [{ modeId: id, durationS: SESSION_DURATION_S }], label: MODE_NAMES[id] };
  }
  const t = finder.next();
  if (!t) return null;
  return {
    cm360: t.cm360,
    segments: FINDER_SEGMENTS.map((modeId) => ({ modeId, durationS: SEGMENT_DURATION_S })),
    label: `Essai ${t.index}/${MAX_TRIALS} max · ${PHASE_LABELS[t.phase]}`,
    finderTrial: t,
  };
}

function beginTrial(next: PlannedTrial): void {
  trial = next;
  engine.setSensitivity(next.cm360, settings.dpi);
  segmentIndex = 0;
  segmentResults = [];
  startSegment(COUNTDOWN_S);
}

function startSegment(countdownS: number): void {
  if (!trial) return;
  const seg = trial.segments[segmentIndex];
  mode?.dispose();
  engine.resetView();
  mode = createMode(seg.modeId, engine, seg.durationS);
  countdownEnd = clock + countdownS;
  const label = finder ? `${trial.label} — ${MODE_NAMES[seg.modeId]}` : trial.label;
  countdownLabel.textContent = label;
  hudLabel.textContent = label;
  hudInfo.textContent = engine.rawInput ? 'Entrée brute activée' : 'Entrée standard (accélération OS possible)';
  setState('countdown');
}

function endSegment(): void {
  if (!mode || !trial) return;
  segmentResults.push(mode.result());
  mode.dispose();
  mode = null;
  segmentIndex++;
  if (segmentIndex < trial.segments.length) startSegment(SEGMENT_GAP_S);
  else endTrial();
}

function endTrial(): void {
  if (!trial) return;
  if (!finder) {
    finishSingle(segmentResults[0]);
    return;
  }
  if (trial.finderTrial) finder.record(trial.finderTrial, Object.fromEntries(segmentResults.map((r) => [r.mode, r.score])));
  const next = planTrial();
  if (next) beginTrial(next);
  else finishFinder();
}

function finishSingle(r: ModeResult): void {
  trial = null;
  lastResult = r;
  setState('results');
  engine.unlock();
  pushHistory({
    date: new Date().toISOString(),
    mode: r.mode,
    score: r.score,
    cm360: currentCm360(),
    verdict: r.diagnosis.verdict,
  });
  renderResults(r);
}

function finishFinder(): void {
  if (!finder) return;
  const r = finder.result();
  finder = null;
  trial = null;
  lastFinderResult = r;
  setState('finder-results');
  engine.unlock();
  pushHistory({
    date: new Date().toISOString(),
    mode: 'finder',
    score: 0,
    cm360: r.recommendedCm360,
    // Le verdict qualifie la sensibilité de départ.
    verdict: r.recommendedFactor > 1.03 ? 'low' : r.recommendedFactor < 1 / 1.03 ? 'high' : 'balanced',
  });
  $('finder-adopt-done').textContent = '';
  renderFinderResults(r, getGame(settings.gameId), settings.dpi);
}

/** Valeur dans le jeu choisi, avec le nom du jeu (ex. « 0.350 (Valorant) »). */
function formatSensInGame(cm360: number): string {
  const game = getGame(settings.gameId);
  return game.yaw ? `${formatGameSens(game, cm360, settings.dpi)} (${game.name})` : `${cm360.toFixed(1)} cm/360`;
}

function openTool(kind: ToolKind): void {
  setState('tool');
  tools.start(kind);
}

function openProgress(): void {
  renderProgress(progressDeps);
  setState('progress');
}

/** Après un import : réglages restaurés dans le formulaire et l'historique réaffiché. */
function applyImportedSettings(imported: Settings): void {
  Object.assign(settings, imported);
  gameSelect.value = getGame(settings.gameId).id;
  settings.gameId = gameSelect.value;
  valueInput.value = String(settings.value);
  dpiInput.value = String(settings.dpi);
  fovInput.value = String(settings.fov);
  onSettingsChange();
  renderHistory();
}

function quitToMenu(): void {
  tools.close();
  mode?.dispose();
  mode = null;
  finder = null;
  trial = null;
  engine.unlock();
  engine.resetView();
  renderHistory();
  setState('menu');
}

function renderResults(r: ModeResult): void {
  const game = getGame(settings.gameId);
  $('results-title').textContent = `${r.modeName} · ${currentCm360().toFixed(1)} cm/360`;
  $('results-score').textContent = String(r.score);
  $('results-metrics').replaceChildren(
    ...r.metrics.map((m) => h('div', { class: 'metric' }, [h('span', { text: m.label }), h('strong', { text: m.value })])),
  );
  const d = r.diagnosis;
  const diag = $('results-diagnosis');
  diag.className = `diagnosis ${d.verdict}`;
  diag.replaceChildren(h('strong', { text: d.title }), h('p', { text: d.message }));

  const apply = $<HTMLButtonElement>('results-apply');
  const hasSuggestion = d.cm360Factor !== 1;
  show(apply, hasSuggestion);
  if (hasSuggestion) {
    const next = cm360ToInput(game, currentCm360() * d.cm360Factor, settings.dpi);
    const unit = game.yaw ? (game.unit ? ` ${game.unit}` : '') : ' cm/360';
    apply.textContent = `Essayer ${next.toFixed(game.decimals + 1)}${unit} et rejouer`;
  }
  $('results-input').textContent =
    `Réglage testé : ${settings.value}${game.unit ? ' ' + game.unit : ''} (${game.name}) à ${settings.dpi} DPI.`;
}

function setCm360(cm360: number): void {
  const game = getGame(settings.gameId);
  settings.value = Number(cm360ToInput(game, cm360, settings.dpi).toFixed(game.decimals + 1));
  valueInput.value = String(settings.value);
  onSettingsChange();
}

function applySuggestion(): void {
  if (!lastResult) return;
  setCm360(currentCm360() * lastResult.diagnosis.cm360Factor);
  prepare(sessionKind);
}

function adoptFinderResult(): void {
  if (!lastFinderResult) return;
  setCm360(lastFinderResult.recommendedCm360);
  $('finder-adopt-done').textContent =
    'Sensibilité enregistrée dans tes réglages. Pense à la reporter dans ton jeu (valeurs ci-dessus).';
}

// ---------------------------------------------------------------- écrans annexes
const tools = new HardwareTools({
  engine,
  getDpi: () => settings.dpi,
  onAdoptDpi: (dpi) => {
    settings.dpi = dpi;
    dpiInput.value = String(dpi);
    onSettingsChange();
  },
  onClose: quitToMenu,
});
const progressDeps = { formatSens: formatSensInGame, onImported: applyImportedSettings, onClose: quitToMenu };
initProgressPage(progressDeps);

// ---------------------------------------------------------------- événements
async function requestLock(errorEl: HTMLElement): Promise<void> {
  sfx.unlock();
  try {
    await engine.lock();
    errorEl.textContent = '';
  } catch {
    // Chrome refuse un nouveau verrouillage juste après un Échap.
    errorEl.textContent = 'Le navigateur a refusé le verrouillage. Patiente une seconde puis reclique.';
  }
}

screens.ready.addEventListener('click', (e) => {
  if ((e.target as HTMLElement).closest('button')) return;
  void requestLock($('ready-error'));
});
screens.paused.addEventListener('click', (e) => {
  if ((e.target as HTMLElement).closest('button')) return;
  void requestLock($('paused-error'));
});
$('ready-back').addEventListener('click', quitToMenu);
$('paused-quit').addEventListener('click', quitToMenu);
$('results-retry').addEventListener('click', () => prepare(sessionKind));
$('results-menu').addEventListener('click', quitToMenu);
$('results-apply').addEventListener('click', applySuggestion);
$('finder-adopt').addEventListener('click', adoptFinderResult);
$('finder-restart').addEventListener('click', () => prepare('finder'));
$('finder-menu').addEventListener('click', quitToMenu);

document.addEventListener('pointerlockchange', () => {
  if (engine.isLocked) {
    if (state === 'ready') {
      const first = planTrial();
      if (first) beginTrial(first);
    } else if (state === 'paused') {
      setState(pausedFrom);
    }
  } else if (state === 'countdown' || state === 'running') {
    pausedFrom = state;
    $('paused-error').textContent = '';
    setState('paused');
  }
});

document.addEventListener('mousedown', (e) => {
  if (e.button !== 0 || state !== 'running' || !mode || !engine.isLocked) return;
  const shot = mode.shoot(clock);
  if (shot === 'hit') {
    sfx.hit();
    crosshair.classList.remove('hit');
    void crosshair.offsetWidth; // relance l'animation CSS
    crosshair.classList.add('hit');
  } else if (shot === 'miss') {
    sfx.miss();
  }
});

// ---------------------------------------------------------------- boucle
let last = performance.now();
function frame(now: number): void {
  const dt = Math.min((now - last) / 1000, 0.1);
  last = now;

  if (state === 'countdown' && mode && trial) {
    clock += dt;
    const remaining = countdownEnd - clock;
    setText(countdownNum, String(Math.max(1, Math.ceil(remaining))));
    // Le mode n'a pas encore démarré : on affiche la durée complète du segment.
    setText(hudTime, trial.segments[segmentIndex].durationS.toFixed(1));
    if (remaining <= 0) {
      mode.start(clock);
      setState('running');
    }
  } else if (state === 'running' && mode) {
    clock += dt;
    mode.update(clock, dt);
    setText(hudTime, mode.timeLeft(clock).toFixed(1));
    setText(hudInfo, mode.hud());
    if (mode.timeLeft(clock) <= 0) endSegment();
  }

  engine.render();
  requestAnimationFrame(frame);
}

initMenu();
setState('menu');
requestAnimationFrame(frame);
