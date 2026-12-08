import { $, h, show } from '../dom';
import type { Engine } from '../engine/engine';
import {
  detectAcceleration,
  matchesDisplayScaling,
  measureDpi,
  validateStroke,
  type AccelResult,
  type Stroke,
  type StrokeKind,
} from './analysis';
import { StrokeRecorder } from './recorder';

export type ToolKind = 'dpi' | 'accel';

interface Step {
  kind: StrokeKind;
  label: string;
  hint: string;
}

const range = (n: number) => Array.from({ length: n }, (_, i) => i + 1);

const PLANS: Record<ToolKind, Step[]> = {
  dpi: range(3).map((i) => ({
    kind: 'dpi',
    label: `Mesure ${i}/3`,
    hint: 'Maintiens le clic gauche, glisse tranquillement d’un repère à l’autre, puis relâche.',
  })),
  accel: [
    ...range(3).map((i) => ({
      kind: 'slow' as const,
      label: `Glissé lent ${i}/3`,
      hint: 'Maintiens le clic et va d’un repère à l’autre LENTEMENT (au moins 1 seconde).',
    })),
    ...range(3).map((i) => ({
      kind: 'fast' as const,
      label: `Glissé rapide ${i}/3`,
      hint: 'Maintiens le clic et va d’un repère à l’autre d’un COUP SEC (moins d’un tiers de seconde).',
    })),
  ],
};

const TITLES: Record<ToolKind, string> = {
  dpi: 'Vérifier mon DPI réel',
  accel: "Détecter l'accélération de la souris",
};

const INSTRUCTIONS: Record<ToolKind, string[]> = {
  dpi: [
    'Pose une règle le long de ton tapis et choisis deux repères (10 cm par défaut, modifiable ci-dessous).',
    'Clique dans la zone ci-dessous pour verrouiller la souris (Échap pour la libérer).',
    'Place un bord de la souris sur le premier repère, maintiens le clic gauche, glisse tranquillement jusqu’au second repère, puis relâche.',
    'Fais-le 3 fois. Entre deux mesures, ramène la souris au départ sans cliquer.',
  ],
  accel: [
    'Choisis deux repères fixes sur ton tapis, espacés de 10 à 20 cm (par exemple les bouts d’une règle).',
    'Clique dans la zone ci-dessous pour verrouiller la souris (Échap pour la libérer).',
    '3 glissés LENTS : clic maintenu, d’un repère à l’autre en au moins 1 seconde, puis relâche.',
    '3 glissés RAPIDES : même trajet, d’un coup sec. Arrête-toi pile sur le repère à chaque fois.',
  ],
};

const pct = (r: number) => `${(r * 100).toFixed(1).replace('.', ',')} %`;

export interface ToolsDeps {
  engine: Engine;
  getDpi: () => number;
  onAdoptDpi: (dpi: number) => void;
  onClose: () => void;
}

/** Écran guidé des outils matériels (DPI réel, accélération). */
export class HardwareTools {
  private kind: ToolKind = 'dpi';
  private phase: 'intro' | 'measuring' | 'done' = 'intro';
  private strokes: Stroke[] = [];
  private message = '';
  private live = 0;
  private isOpen = false;
  private adoptDpi = 0;
  private readonly recorder: StrokeRecorder;

  private readonly zone = $('tool-zone');
  private readonly distance = $<HTMLInputElement>('tool-distance');

  constructor(private readonly deps: ToolsDeps) {
    this.recorder = new StrokeRecorder(
      () => this.isOpen && this.phase === 'measuring' && deps.engine.isLocked,
      (s) => this.onStroke(s),
      (counts) => this.onLive(counts),
    );
    this.zone.addEventListener('click', () => void this.lock());
    this.zone.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        void this.lock();
      }
    });
    $('tool-restart').addEventListener('click', () => this.start(this.kind));
    $('tool-close').addEventListener('click', () => deps.onClose());
    $('tool-adopt').addEventListener('click', () => {
      deps.onAdoptDpi(this.adoptDpi);
      show($('tool-adopt'), false);
      this.message = `DPI mis à jour : ${this.adoptDpi}.`;
      this.renderZone();
    });
    document.addEventListener('pointerlockchange', () => this.onLockChange());
  }

  start(kind: ToolKind): void {
    this.kind = kind;
    this.isOpen = true;
    this.phase = 'intro';
    this.strokes = [];
    this.message = '';
    this.live = 0;
    // Peut rester désactivé si l'outil a été fermé en pleine mesure.
    this.distance.disabled = false;
    this.recorder.attach();
    $('tool-title').textContent = TITLES[kind];
    $('tool-instructions').replaceChildren(...INSTRUCTIONS[kind].map((t) => h('li', { text: t })));
    show($('tool-distance-label'), kind === 'dpi');
    show($('tool-result'), false);
    show($('tool-adopt'), false);
    this.render();
  }

  close(): void {
    if (!this.isOpen) return;
    this.isOpen = false;
    this.recorder.detach();
    this.deps.engine.unlock();
  }

  private async lock(): Promise<void> {
    if (!this.isOpen || this.phase === 'done') return;
    if (this.kind === 'dpi' && !this.distanceValid()) {
      this.message = 'Indique une distance entre 3 et 40 cm.';
      this.renderZone();
      return;
    }
    try {
      await this.deps.engine.lock();
    } catch {
      this.message = 'Le navigateur a refusé le verrouillage. Patiente une seconde puis reclique.';
      this.renderZone();
    }
  }

  private distanceValid(): boolean {
    const d = this.distance.valueAsNumber;
    return Number.isFinite(d) && d >= 3 && d <= 40;
  }

  private onLockChange(): void {
    if (!this.isOpen) return;
    if (this.deps.engine.isLocked && this.phase === 'intro') {
      this.phase = 'measuring';
      this.distance.disabled = true;
    }
    this.renderZone();
  }

  private onLive(counts: number): void {
    this.live = counts;
    this.renderZone();
  }

  private onStroke(s: Stroke): void {
    const step = PLANS[this.kind][this.strokes.length];
    if (!step) return;
    const error = validateStroke(s, step.kind);
    this.live = 0;
    if (error) {
      this.message = `${error} Recommence ce glissé.`;
      this.render();
      return;
    }
    this.message = '';
    this.strokes.push(s);
    if (this.strokes.length === PLANS[this.kind].length) this.finish();
    else this.render();
  }

  private finish(): void {
    this.phase = 'done';
    this.distance.disabled = false;
    this.deps.engine.unlock();
    if (this.kind === 'dpi') this.renderDpiResult();
    else this.renderAccelResult();
    this.render();
  }

  private render(): void {
    this.renderProgress();
    this.renderZone();
  }

  private renderProgress(): void {
    $('tool-progress').replaceChildren(
      ...PLANS[this.kind].map((step, i) => {
        const s = this.strokes[i];
        const done = s ? `${Math.round(s.counts)} counts en ${s.durationS.toFixed(2).replace('.', ',')} s ✓` : '–';
        return h('li', { class: s ? 'done' : i === this.strokes.length ? 'current' : '' }, [
          h('span', { text: step.label }),
          h('span', { text: done }),
        ]);
      }),
    );
  }

  private renderZone(): void {
    show(this.zone, this.phase !== 'done');
    const locked = this.deps.engine.isLocked;
    const step = PLANS[this.kind][this.strokes.length];
    let title: string;
    let detail = '';
    if (this.phase === 'intro') {
      title = 'Clique ici pour commencer';
      detail = 'La souris sera verrouillée pendant la mesure. Échap pour la libérer.';
    } else if (!locked) {
      title = 'En pause : clique ici pour reprendre';
    } else {
      title = step ? step.label : 'Terminé';
      detail = step ? step.hint : '';
    }
    this.zone.classList.toggle('active', this.phase === 'measuring' && locked);
    this.zone.replaceChildren(
      h('strong', { text: title }),
      h('span', { text: detail }),
      h('span', { class: 'tool-live', text: this.phase === 'measuring' && locked ? `${Math.round(this.live)} counts` : '' }),
      h('span', { class: 'tool-message', text: this.message }),
    );
  }

  private renderDpiResult(): void {
    const r = measureDpi(this.strokes, this.distance.valueAsNumber);
    const declared = this.deps.getDpi();
    const dpi = Math.round(r.dpi);
    const diff = r.dpi / declared - 1;
    const scaling = matchesDisplayScaling(r.dpi, declared, window.devicePixelRatio);
    let verdict: string;
    let text: string;
    if (!r.reliable) {
      verdict = 'low';
      text = `Tes 3 mesures sont trop différentes (écart de ${pct(r.spread)}). Recommence en suivant bien ta règle, d’un repère exact à l’autre.`;
    } else if (scaling) {
      verdict = 'low';
      text =
        `L’écart avec ton DPI annoncé (${declared}) correspond exactement à la mise à l’échelle de ton écran ` +
        `(${Math.round(window.devicePixelRatio * 100)} %) : il vient du navigateur, pas de ta souris. Garde ton DPI annoncé.`;
    } else if (Math.abs(diff) <= 0.03) {
      verdict = 'balanced';
      text = `Correspond à ton DPI annoncé (${declared}) : écart de ${pct(Math.abs(diff))}, dans la marge d’erreur de la mesure.`;
    } else {
      verdict = 'high';
      text = `Écart de ${pct(Math.abs(diff))} avec ton DPI annoncé (${declared}). Utilise le DPI mesuré pour que le cm/360 et les conversions soient exacts.`;
    }
    const notes = [text];
    if (!this.deps.engine.rawInput) {
      notes.push('Entrée standard : la mesure inclut la vitesse du pointeur de Windows. Utilise Chrome ou Edge pour une mesure exacte.');
    }
    this.showResult(verdict, `DPI mesuré : ${dpi}`, notes);
    this.adoptDpi = dpi;
    const adopt = $('tool-adopt');
    adopt.textContent = `Utiliser ${dpi} DPI`;
    show(adopt, r.reliable && !scaling && Math.abs(diff) > 0.01);
  }

  private renderAccelResult(): void {
    const slow = this.strokes.slice(0, 3);
    const fast = this.strokes.slice(3);
    const r: AccelResult = detectAcceleration(slow, fast);
    const gap = pct(Math.abs(r.ratio - 1));
    const texts: Record<string, [string, string, string]> = {
      none: ['balanced', 'Aucune accélération détectée ✅', `Lents et rapides parcourent la même distance (écart de ${gap}).`],
      acceleration: [
        'high',
        'Accélération détectée ⚠️',
        `Un geste rapide fait parcourir ${gap} de distance en plus. Désactive « Améliorer la précision du pointeur » ` +
          '(Windows : Paramètres → Bluetooth et appareils → Souris → Paramètres de souris supplémentaires → Options du pointeur) ' +
          'et toute accélération dans le logiciel de ta souris.',
      ],
      deceleration: [
        'high',
        'Décélération détectée ⚠️',
        `Un geste rapide fait parcourir ${gap} de distance en moins. Causes fréquentes : capteur qui « décroche » ` +
          '(surface inadaptée, souris soulevée) ou réglage du logiciel de la souris.',
      ],
      speed: [
        'low',
        'Résultat incertain',
        'Tes glissés rapides n’étaient pas assez rapides par rapport aux lents. Recommence en accentuant la différence.',
      ],
      irregular: [
        'low',
        'Résultat incertain',
        'Les distances parcourues sont trop irrégulières. Utilise deux repères fixes et arrête-toi pile dessus.',
      ],
      borderline: [
        'low',
        'Résultat incertain',
        `Écart de ${gap} : peut-être une légère accélération, ou une imprécision du geste. Recommence pour confirmer.`,
      ],
    };
    const [verdict, title, text] = texts[r.verdict === 'uncertain' ? (r.reason ?? 'borderline') : r.verdict];
    const notes = [
      text,
      this.deps.engine.rawInput
        ? 'Mesure en entrée brute : elle détecte l’accélération du logiciel ou du firmware de ta souris. Celle de Windows est ignorée par Trackshot et la plupart des jeux, mais reste à désactiver pour les jeux sans entrée brute.'
        : 'Mesure en entrée standard : elle inclut l’accélération de Windows.',
    ];
    this.showResult(verdict, title, notes);
  }

  private showResult(verdict: string, title: string, notes: string[]): void {
    const box = $('tool-result');
    box.className = `diagnosis ${verdict}`;
    box.replaceChildren(h('strong', { text: title }), ...notes.map((n) => h('p', { text: n })));
    show(box, true);
  }
}
