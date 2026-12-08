import type { Page } from '@playwright/test';
import { test, expect, clickToLock, drag } from './fixtures';

/**
 * Verrouille la souris, attend que l'outil affiche la première étape, puis fige
 * l'horloge : les durées des glissés ne dépendent plus que de `drag()`, pas de
 * la vitesse de la machine.
 */
async function startMeasuring(page: Page, firstStep: string): Promise<void> {
  await clickToLock(page, '#tool-zone');
  await expect(page.locator('#tool-zone strong')).toHaveText(firstStep);
  await page.clock.pauseAt(new Date(Date.now() + 60_000));
}

// Petit écran : les glissés font tourner beaucoup d'images, le rendu logiciel coûte moins cher.
test.use({ viewport: { width: 640, height: 400 } });

test.describe('Outils matériels', () => {
  test('mesure le DPI réel et propose de l’adopter', async ({ page }) => {
    await page.goto('./');
    await page.fill('#dpi', '800');
    await page.click('button[data-tool="dpi"]');
    await expect(page.locator('#tool')).toBeVisible();
    await startMeasuring(page, 'Mesure 1/3');

    // Glissé trop rapide : refusé, la mesure 1 reste à faire.
    await drag(page, 3213, 2, 50);
    await expect(page.locator('#tool-zone .tool-message')).toContainText('Recommence ce glissé');
    await expect(page.locator('#tool-progress li.done')).toHaveCount(0);

    // Souris annoncée à 800 DPI qui en fait 816 : 3213 counts sur 10 cm (3213 / (10 / 2,54) ≈ 816,1).
    for (const counts of [3205, 3213, 3221]) await drag(page, counts, 10, 60);
    await expect(page.locator('#tool-result')).toContainText('DPI mesuré : 816');
    await expect(page.locator('#tool-progress li.done')).toHaveCount(3);

    const adopt = page.locator('#tool-adopt');
    await expect(adopt).toHaveText('Utiliser 816 DPI');
    await adopt.click();
    await page.click('#tool-close');
    await expect(page.locator('#dpi')).toHaveValue('816');
  });

  test('la distance redevient modifiable après une mesure interrompue', async ({ page }) => {
    await page.goto('./');
    await page.click('button[data-tool="dpi"]');
    await startMeasuring(page, 'Mesure 1/3');
    await expect(page.locator('#tool-distance')).toBeDisabled();
    await page.evaluate(() => document.exitPointerLock());
    await expect(page.locator('#tool-zone strong')).toHaveText('En pause : clique ici pour reprendre');
    await page.click('#tool-close');
    await expect(page.locator('#menu')).toBeVisible();

    await page.click('button[data-tool="dpi"]');
    await expect(page.locator('#tool-distance')).toBeEnabled();
    await expect(page.locator('#tool-zone strong')).toHaveText('Clique ici pour commencer');
  });

  test('ne détecte aucune accélération quand les distances sont identiques', async ({ page }) => {
    await page.goto('./');
    await page.click('button[data-tool="accel"]');
    await startMeasuring(page, 'Glissé lent 1/3');
    for (const counts of [1500, 1510, 1495]) await drag(page, counts, 10, 130); // lents : ~1,3 s
    for (const counts of [1505, 1498, 1512]) await drag(page, counts, 4, 40); // rapides : ~0,16 s
    await expect(page.locator('#tool-result')).toContainText('Aucune accélération détectée');
  });

  test('détecte une accélération quand les gestes rapides vont plus loin', async ({ page }) => {
    await page.goto('./');
    await page.click('button[data-tool="accel"]');
    await startMeasuring(page, 'Glissé lent 1/3');
    for (const counts of [1500, 1510, 1495]) await drag(page, counts, 10, 130);
    for (const counts of [1800, 1790, 1812]) await drag(page, counts, 4, 40); // +20 %
    await expect(page.locator('#tool-result')).toContainText('Accélération détectée');
  });
});
