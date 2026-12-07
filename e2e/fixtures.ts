import { test as base, expect, type Page } from '@playwright/test';

/**
 * Fixture commune : collecte les erreurs console, les exceptions et les
 * violations de CSP, et fait échouer le test s'il y en a.
 * L'horloge est simulée (page.clock) : le jeu avance image par image via `advance()`.
 */
export const test = base.extend<{ errors: string[] }>({
  errors: [
    async ({ page }, use) => {
      const errors: string[] = [];
      page.on('console', (m) => {
        if (m.type() === 'error') errors.push(m.text());
      });
      page.on('pageerror', (e) => errors.push(String(e)));
      await page.addInitScript(() => {
        document.addEventListener('securitypolicyviolation', (e) => {
          console.error(`Violation CSP : ${e.violatedDirective} (${e.blockedURI})`);
        });
      });
      await page.clock.install();
      await use(errors);
      expect(errors, 'erreurs console / CSP').toEqual([]);
    },
    { auto: true },
  ],
});

export { expect };

/** Fait avancer le jeu de `frames` images de 100 ms (dt maximal du moteur). */
export async function advance(page: Page, frames = 1): Promise<void> {
  for (let i = 0; i < frames; i++) await page.clock.fastForward(100);
}

export const isLocked = (page: Page) => page.evaluate(() => !!document.pointerLockElement);

/**
 * Clique sur `selector` (ou au centre de l'écran) jusqu'à obtenir le verrouillage.
 * Chromium refuse un nouveau verrouillage juste après une libération : on réessaie.
 * En cas d'échec, le message affiché par l'application figure dans l'erreur.
 */
export async function clickToLock(page: Page, selector?: string): Promise<void> {
  await expect(async () => {
    if (selector) await page.click(selector);
    else {
      const vp = page.viewportSize() ?? { width: 1280, height: 800 };
      await page.mouse.click(vp.width / 2, vp.height / 2);
    }
    try {
      await expect.poll(() => isLocked(page), { timeout: 2000 }).toBe(true);
    } catch {
      const shown = await page.locator('#ready-error, #paused-error, #tool-zone .tool-message').allTextContents();
      throw new Error(`Verrouillage non obtenu. Message de l'application : « ${shown.join(' ').trim() || 'aucun'} »`);
    }
  }).toPass({ timeout: 30_000 });
}

/** Avance le jeu jusqu'à ce que `selector` soit visible, en tirant de temps en temps. */
export async function playUntilVisible(page: Page, selector: string, maxFrames: number): Promise<number> {
  for (let i = 0; i < maxFrames; i++) {
    if (i % 20 === 0) {
      if (await page.isVisible(selector)) return i;
      await page.mouse.down();
      await page.mouse.up();
    }
    await page.clock.fastForward(100);
  }
  await expect(page.locator(selector)).toBeVisible();
  return maxFrames;
}

/**
 * Simule un glissé souris (clic gauche maintenu) de `counts` counts horizontaux,
 * en `steps` déplacements espacés de `stepMs` ms (horloge simulée).
 *
 * Les événements sont créés directement avec leur `movementX` : sous verrouillage,
 * le curseur simulé de Playwright est recentré par Chromium et ne produit pas de
 * déplacements fiables, alors qu'une vraie souris envoie des counts bruts.
 */
export async function drag(page: Page, counts: number, steps: number, stepMs: number): Promise<void> {
  const fire = (type: string, movementX = 0) =>
    page.evaluate(([t, m]) => document.dispatchEvent(new MouseEvent(t, { button: 0, movementX: m })), [type, movementX] as const);
  await fire('mousedown');
  let sent = 0;
  for (let i = 1; i <= steps; i++) {
    await page.clock.runFor(stepMs);
    const target = Math.round((counts * i) / steps);
    await fire('mousemove', target - sent);
    sent = target;
  }
  await fire('mouseup');
}
