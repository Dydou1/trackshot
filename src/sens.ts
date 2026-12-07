/**
 * Calculs de sensibilité.
 *
 * Le « yaw » d'un jeu = nombre de degrés de rotation par « count » (pas) de
 * souris quand la sensibilité vaut 1. Avec le DPI on obtient la référence
 * universelle : le cm/360 (centimètres de tapis pour faire un tour complet).
 *
 *   cm/360 = (2,54 × 360) / (DPI × sensibilité × yaw)
 */
const INCH_CM = 2.54;

export function cm360FromSens(sens: number, yaw: number, dpi: number): number {
  return (INCH_CM * 360) / (dpi * sens * yaw);
}

export function sensFromCm360(cm360: number, yaw: number, dpi: number): number {
  return (INCH_CM * 360) / (dpi * cm360 * yaw);
}

/** Degrés de rotation pour un count de souris, à un cm/360 et un DPI donnés. */
export function degreesPerCount(cm360: number, dpi: number): number {
  return (INCH_CM * 360) / (cm360 * dpi);
}

export function isPositiveNumber(n: number): boolean {
  return Number.isFinite(n) && n > 0;
}
