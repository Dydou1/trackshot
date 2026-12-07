import * as THREE from 'three';
import { clamp, DEG, dirFromAngles, wrapDeg } from '../math';
import { degreesPerCount } from '../sens';

/** Distance caméra → cibles (unités de la scène). */
export const TARGET_DISTANCE = 12;

export class Target {
  readonly mesh: THREE.Mesh<THREE.SphereGeometry, THREE.MeshStandardMaterial>;
  az = 0;
  el = 0;

  constructor(readonly radiusDeg: number, color: number) {
    const radius = TARGET_DISTANCE * Math.sin(radiusDeg * DEG);
    this.mesh = new THREE.Mesh(
      new THREE.SphereGeometry(radius, 32, 16),
      new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 0.35, roughness: 0.4 }),
    );
  }

  setAngles(az: number, el: number): void {
    this.az = az;
    this.el = el;
    const d = dirFromAngles(az, el);
    this.mesh.position.set(d.x * TARGET_DISTANCE, d.y * TARGET_DISTANCE, d.z * TARGET_DISTANCE);
  }

  setColor(color: number): void {
    this.mesh.material.color.setHex(color);
    this.mesh.material.emissive.setHex(color);
  }

  set visible(v: boolean) {
    this.mesh.visible = v;
  }
}

/**
 * Moteur 3D : scène, caméra à la première personne et lecture de la souris.
 * La rotation de la caméra est calculée à partir des « counts » bruts de la
 * souris, exactement comme dans un FPS, pour reproduire un cm/360 précis.
 */
export class Engine {
  /** Orientation de la visée, en degrés (voir conventions dans math.ts). */
  az = 0;
  el = 0;
  /** true si le navigateur fournit le mouvement brut (sans accélération de l'OS). */
  rawInput = false;

  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(70, 1, 0.05, 300);
  private degPerCount = 0.044;
  private hfov = 103;

  constructor(private readonly canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.camera.rotation.order = 'YXZ';
    this.buildRoom();
    window.addEventListener('resize', () => this.resize());
    document.addEventListener('mousemove', (e) => this.onMouseMove(e));
    this.resize();
  }

  get isLocked(): boolean {
    return document.pointerLockElement === this.canvas;
  }

  setSensitivity(cm360: number, dpi: number): void {
    this.degPerCount = degreesPerCount(cm360, dpi);
  }

  /** FOV horizontal en degrés (comme dans la plupart des FPS). */
  setHorizontalFov(hfov: number): void {
    this.hfov = clamp(hfov, 60, 140);
    this.resize();
  }

  resetView(): void {
    this.az = 0;
    this.el = 0;
  }

  /**
   * Verrouille la souris. On demande d'abord le mouvement « non ajusté »
   * (Chrome/Edge) qui ignore l'accélération de Windows ; sinon on se rabat
   * sur le verrouillage classique.
   */
  async lock(): Promise<void> {
    try {
      await this.requestLock({ unadjustedMovement: true });
      this.rawInput = 'userAgentData' in navigator;
    } catch (err) {
      if (err instanceof DOMException && err.name === 'NotSupportedError') {
        await this.requestLock();
        this.rawInput = false;
      } else {
        throw err;
      }
    }
  }

  /**
   * Enveloppe requestPointerLock dans une Promise fiable.
   * - Navigateurs récents : la méthode renvoie une Promise, on s'y fie
   *   exclusivement (écouter aussi « pointerlockerror » capterait l'erreur
   *   d'une tentative précédente et ferait échouer celle-ci à tort).
   * - Anciens navigateurs : rien n'est renvoyé, le résultat n'arrive que par
   *   les événements « pointerlockchange » / « pointerlockerror ».
   */
  private requestLock(options?: { unadjustedMovement?: boolean }): Promise<void> {
    const canvas = this.canvas as HTMLCanvasElement & {
      requestPointerLock(options?: { unadjustedMovement?: boolean }): Promise<void> | undefined;
    };
    let result: Promise<void> | undefined;
    try {
      result = canvas.requestPointerLock(options);
    } catch (err) {
      return Promise.reject(err instanceof Error ? err : new Error(String(err)));
    }
    if (result instanceof Promise) return result;

    return new Promise<void>((resolve, reject) => {
      const cleanup = () => {
        document.removeEventListener('pointerlockchange', onChange);
        document.removeEventListener('pointerlockerror', onError);
      };
      const onChange = () => {
        if (!this.isLocked) return;
        cleanup();
        resolve();
      };
      const onError = () => {
        cleanup();
        reject(new DOMException('Verrouillage de la souris refusé', 'SecurityError'));
      };
      document.addEventListener('pointerlockchange', onChange);
      document.addEventListener('pointerlockerror', onError);
    });
  }

  unlock(): void {
    if (this.isLocked) document.exitPointerLock();
  }

  createTarget(radiusDeg: number, color: number): Target {
    const t = new Target(radiusDeg, color);
    this.scene.add(t.mesh);
    return t;
  }

  removeTarget(t: Target): void {
    this.scene.remove(t.mesh);
    t.mesh.geometry.dispose();
    t.mesh.material.dispose();
  }

  render(): void {
    this.camera.rotation.set(this.el * DEG, -this.az * DEG, 0);
    this.renderer.render(this.scene, this.camera);
  }

  private onMouseMove(e: MouseEvent): void {
    if (!this.isLocked) return;
    this.az = wrapDeg(this.az + e.movementX * this.degPerCount);
    this.el = clamp(this.el - e.movementY * this.degPerCount, -89, 89);
  }

  private resize(): void {
    const w = window.innerWidth;
    const h = window.innerHeight;
    this.renderer.setSize(w, h, false);
    const aspect = w / h;
    this.camera.aspect = aspect;
    // Conversion FOV horizontal → FOV vertical (Three.js attend le vertical).
    this.camera.fov = (2 * Math.atan(Math.tan((this.hfov * DEG) / 2) / aspect)) / DEG;
    this.camera.updateProjectionMatrix();
  }

  /** Pièce cubique quadrillée : les repères visuels aident à « sentir » la rotation. */
  private buildRoom(): void {
    const size = 256;
    const c = document.createElement('canvas');
    c.width = c.height = size;
    const ctx = c.getContext('2d')!;
    ctx.fillStyle = '#161a24';
    ctx.fillRect(0, 0, size, size);
    ctx.strokeStyle = '#323b50';
    ctx.lineWidth = 2;
    ctx.strokeRect(0, 0, size, size);
    ctx.strokeStyle = '#242b3a';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(size / 2, 0);
    ctx.lineTo(size / 2, size);
    ctx.moveTo(0, size / 2);
    ctx.lineTo(size, size / 2);
    ctx.stroke();

    const tex = new THREE.CanvasTexture(c);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(16, 16);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = this.renderer.capabilities.getMaxAnisotropy();

    const room = new THREE.Mesh(
      new THREE.BoxGeometry(80, 80, 80),
      new THREE.MeshBasicMaterial({ map: tex, side: THREE.BackSide }),
    );
    room.position.y = 30; // sol à -10 sous les yeux du joueur
    this.scene.add(room);

    this.scene.add(new THREE.HemisphereLight(0xffffff, 0x334, 1.4));
    const sun = new THREE.DirectionalLight(0xffffff, 1.6);
    sun.position.set(5, 10, 7);
    this.scene.add(sun);
  }
}
