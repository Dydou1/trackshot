/** Petits sons générés à la volée (aucun fichier audio à charger). */
export class Sfx {
  private ctx?: AudioContext;

  /** Doit être appelé pendant un geste utilisateur (clic). */
  unlock(): void {
    try {
      this.ctx ??= new AudioContext();
      if (this.ctx.state === 'suspended') void this.ctx.resume();
    } catch {
      this.ctx = undefined; // pas de son, mais l'app continue de fonctionner
    }
  }

  hit(): void {
    this.beep(880, 0.05, 0.07);
  }

  miss(): void {
    this.beep(180, 0.06, 0.04);
  }

  private beep(freq: number, duration: number, volume: number): void {
    const ctx = this.ctx;
    if (!ctx) return;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.frequency.value = freq;
    gain.gain.setValueAtTime(volume, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + duration);
    osc.connect(gain).connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + duration);
  }
}
