/**
 * Conventions d'angles utilisées partout dans l'app :
 *  - az (azimut) en degrés, positif vers la DROITE, ramené dans [-180, 180)
 *  - el (élévation) en degrés, positif vers le HAUT, dans [-89, 89]
 * La caméra regarde vers -Z quand az = el = 0 (convention Three.js).
 */
export const DEG = Math.PI / 180;

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export function dirFromAngles(az: number, el: number): Vec3 {
  const a = az * DEG;
  const e = el * DEG;
  return {
    x: Math.sin(a) * Math.cos(e),
    y: Math.sin(e),
    z: -Math.cos(a) * Math.cos(e),
  };
}

/** Angle (en degrés) entre deux directions de visée. */
export function angleBetween(az1: number, el1: number, az2: number, el2: number): number {
  const a = dirFromAngles(az1, el1);
  const b = dirFromAngles(az2, el2);
  const dot = a.x * b.x + a.y * b.y + a.z * b.z;
  return Math.acos(Math.min(1, Math.max(-1, dot))) / DEG;
}

/** Ramène un angle dans [-180, 180). */
export function wrapDeg(a: number): number {
  return ((((a + 180) % 360) + 360) % 360) - 180;
}

export function clamp(v: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, v));
}

export function rand(min: number, max: number): number {
  return min + Math.random() * (max - min);
}
