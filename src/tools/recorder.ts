import type { Stroke } from './analysis';

/**
 * Enregistre des « glissés » : clic gauche maintenu → déplacement → relâchement.
 * Les mouvements sont lus en counts bruts (movementX/Y) pendant le verrouillage.
 */
export class StrokeRecorder {
  private active = false;
  private moved = false;
  private dx = 0;
  private dy = 0;
  private tFirst = 0;
  private tLast = 0;
  private attached = false;

  constructor(
    private readonly canRecord: () => boolean,
    private readonly onStroke: (s: Stroke) => void,
    private readonly onLive: (counts: number) => void,
  ) {}

  attach(): void {
    if (this.attached) return;
    this.attached = true;
    document.addEventListener('mousedown', this.down);
    document.addEventListener('mousemove', this.move);
    document.addEventListener('mouseup', this.up);
  }

  detach(): void {
    this.attached = false;
    this.active = false;
    document.removeEventListener('mousedown', this.down);
    document.removeEventListener('mousemove', this.move);
    document.removeEventListener('mouseup', this.up);
  }

  private readonly down = (e: MouseEvent): void => {
    if (e.button !== 0 || !this.canRecord()) return;
    this.active = true;
    this.moved = false;
    this.dx = 0;
    this.dy = 0;
    this.onLive(0);
  };

  private readonly move = (e: MouseEvent): void => {
    if (!this.active || !this.canRecord()) return;
    if (!e.movementX && !e.movementY) return;
    const t = performance.now();
    if (!this.moved) {
      this.moved = true;
      this.tFirst = t;
    }
    this.tLast = t;
    this.dx += e.movementX;
    this.dy += e.movementY;
    this.onLive(Math.hypot(this.dx, this.dy));
  };

  private readonly up = (e: MouseEvent): void => {
    if (e.button !== 0 || !this.active) return;
    this.active = false;
    if (!this.moved || !this.canRecord()) return;
    this.onStroke({ counts: Math.hypot(this.dx, this.dy), durationS: (this.tLast - this.tFirst) / 1000 });
  };
}
