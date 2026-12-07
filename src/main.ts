import './style.css';
import { $, h, show } from './dom';
import { Engine } from './engine/engine';
import { cm360ToInput, convertAll, GAMES, getGame, inputToCm360 } from './games';
import { FlickMode } from './modes/flick';
import { TrackingMode } from './modes/tracking';
import type { GameMode, ModeId, ModeResult } from './modes/types';
import { isPositiveNumber } from './sens';
import { Sfx } from './sfx';
import { loadHistory, loadSettings, pushHistory, saveSettings, type Settings } from './storage';

type State = 'menu' | 'ready' | 'countdown' | 'running' | 'paused' | 'results';

const COUNTDOWN_S = 3;
const MODE_NAMES: Record<ModeId, string> = { flick: 'Flick', tracking: 'Tracking' };
const VERDICT_LABELS = { high: 'Trop haute', low: 'Trop basse', balanced: 'Équilibrée', unknown: '–' };

// ---------------------------------------------------------------- éléments
const canvas = $<HTMLCanvasElement>('view');
const crosshair = $('crosshair');
const screens = {
  menu: $('menu'),
  ready: $('ready'),
  paused: $('paused'),
  results: $('results'),
};
const hud = $('hud');
const hudTime = $('hud-time');
const hudInfo = $('hud-info');
const countdownEl = $('countdown');

const gameSelect = $<HTMLSelectElement>('game');
const valueInput = $<HTMLInputElement>('value');
const dpiInput = $<HTMLInputElement>('dpi');
const fovInput = $<HTMLInputElement>('fov');

// ---------------------------------------------------------------- état
const engine = new Engine(canvas);
const sfx = new Sfx();
const settings: Settings = loadSettings();
let state: State = 'menu';
let pausedFrom: 'countdown' | 'running' = 'running';
let modeId: ModeId = 'flick';
let mode: GameMode | null = null;
let clock = 0;
let countdownEnd = 0;
let lastResult: ModeResult | null = null;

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
    if (settingsValid()) {
      const game = getGame(settings.gameId);
      settings.value = Number(cm360ToInput(game, cm360, settings.dpi).toFixed(game.decimals + 1));
      valueInput.value = String(settings.value);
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
  document.querySelectorAll<HTMLButtonElement>('button.mode').forEach((btn) => {
    btn.addEventListener('click', () => prepare(btn.dataset.mode as ModeId));
  });

  onSettingsChange();
  renderHistory();
}

function onSettingsChange(): void {
  const game = getGame(settings.gameId);
  $('value-label').textContent = game.inputLabel;
  $('game-note').textContent = game.note ?? '';

  const valid = settingsValid();
  document.querySelectorAll<HTMLButtonElement>('button.mode').forEach((b) => (b.disabled = !valid));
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
  show($('history-card'), entries.length > 0);
  const table = $('history');
  table.replaceChildren(
    h('tr', {}, ['Date', 'Exercice', 'cm/360', 'Score', 'Sensibilité'].map((t) => h('th', { text: t }))),
  );
  for (const e of entries) {
    table.append(
      h('tr', {}, [
        h('td', { text: new Date(e.date).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' }) }),
        h('td', { text: MODE_NAMES[e.mode] ?? '?' }),
        h('td', { text: Number(e.cm360).toFixed(1) }),
        h('td', { text: String(Number(e.score)) }),
        h('td', { text: VERDICT_LABELS[e.verdict] ?? '–' }),
      ]),
    );
  }
}

// ---------------------------------------------------------------- session
function prepare(id: ModeId): void {
  if (!settingsValid()) return;
  modeId = id;
  engine.setSensitivity(currentCm360(), settings.dpi);
  engine.setHorizontalFov(settings.fov);
  $('ready-title').textContent = `${MODE_NAMES[id]} · ${currentCm360().toFixed(1)} cm/360`;
  $('ready-error').textContent = '';
  setState('ready');
}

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

function startSession(): void {
  mode?.dispose();
  engine.resetView();
  mode = modeId === 'flick' ? new FlickMode(engine) : new TrackingMode(engine);
  countdownEnd = clock + COUNTDOWN_S;
  hudInfo.textContent = engine.rawInput ? 'Entrée brute activée' : 'Entrée standard (accélération OS possible)';
  setState('countdown');
}

function finishSession(): void {
  if (!mode) return;
  lastResult = mode.result();
  mode.dispose();
  mode = null;
  setState('results');
  engine.unlock();
  pushHistory({
    date: new Date().toISOString(),
    mode: lastResult.mode,
    score: lastResult.score,
    cm360: currentCm360(),
    verdict: lastResult.diagnosis.verdict,
  });
  renderResults(lastResult);
}

function quitToMenu(): void {
  mode?.dispose();
  mode = null;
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
  $('results-input').textContent = `Réglage testé : ${settings.value}${game.unit ? ' ' + game.unit : ''} (${game.name}) à ${settings.dpi} DPI.`;
}

function applySuggestion(): void {
  if (!lastResult) return;
  const game = getGame(settings.gameId);
  const cm360 = currentCm360() * lastResult.diagnosis.cm360Factor;
  settings.value = Number(cm360ToInput(game, cm360, settings.dpi).toFixed(game.decimals + 1));
  valueInput.value = String(settings.value);
  onSettingsChange();
  prepare(modeId);
}

// ---------------------------------------------------------------- événements
screens.ready.addEventListener('click', (e) => {
  if ((e.target as HTMLElement).closest('button')) return;
  void requestLock($('ready-error'));
});
screens.paused.addEventListener('click', (e) => {
  if ((e.target as HTMLElement).closest('button')) return;
  void requestLock($('paused-error'));
});
$('ready-back').addEventListener('click', () => setState('menu'));
$('paused-quit').addEventListener('click', quitToMenu);
$('results-retry').addEventListener('click', () => prepare(modeId));
$('results-menu').addEventListener('click', quitToMenu);
$('results-apply').addEventListener('click', applySuggestion);

document.addEventListener('pointerlockchange', () => {
  if (engine.isLocked) {
    if (state === 'ready') startSession();
    else if (state === 'paused') setState(pausedFrom);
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

  if (state === 'countdown' && mode) {
    clock += dt;
    const remaining = countdownEnd - clock;
    countdownEl.textContent = String(Math.ceil(remaining));
    hudTime.textContent = '30.0';
    if (remaining <= 0) {
      mode.start(clock);
      setState('running');
    }
  } else if (state === 'running' && mode) {
    clock += dt;
    mode.update(clock, dt);
    hudTime.textContent = mode.timeLeft(clock).toFixed(1);
    hudInfo.textContent = mode.hud();
    if (mode.timeLeft(clock) <= 0) finishSession();
  }

  engine.render();
  requestAnimationFrame(frame);
}

initMenu();
setState('menu');
requestAnimationFrame(frame);
