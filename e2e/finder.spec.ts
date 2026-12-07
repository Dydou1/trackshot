import { test, expect, clickToLock, playUntilVisible } from './fixtures';

// Petit écran : le rendu logiciel (SwiftShader) est plus rapide.
test.use({ viewport: { width: 640, height: 400 } });

test('l’assistant de sensibilité va jusqu’à une recommandation', async ({ page }) => {
  test.setTimeout(20 * 60_000);
  await page.goto('./');
  await page.click('button[data-mode="finder"]');
  await clickToLock(page);

  // Jusqu'à 13 essais × 3 segments de 10 s, plus les comptes à rebours.
  await playUntilVisible(page, '#finder-results', 6000);
  await expect(page.locator('#finder-cm360')).toContainText('cm');
  await expect(page.locator('#finder-confidence')).not.toBeEmpty();
  expect(await page.locator('#finder-chart .chart-dot').count()).toBeGreaterThanOrEqual(5);

  await page.click('#finder-adopt');
  await expect(page.locator('#finder-adopt-done')).not.toBeEmpty();
  await page.click('#finder-menu');
  await expect(page.locator('#history tr:has(td)').first()).toContainText('Assistant');
});
