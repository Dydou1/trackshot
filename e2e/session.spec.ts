import { test, expect, advance, clickToLock, isLocked, playUntilVisible } from './fixtures';

// Petit écran : le rendu WebGL logiciel (SwiftShader) coûte moins cher.
test.use({ viewport: { width: 640, height: 400 } });

test.describe('Exercices', () => {
  test.describe.configure({ timeout: 4 * 60_000 });

  test('une session de flick complète enregistre un résultat', async ({ page }) => {
    await page.goto('./');
    await page.click('button[data-mode="flick"]');
    await expect(page.locator('#ready')).toBeVisible();
    await clickToLock(page);
    await expect(page.locator('#countdown')).toBeVisible();

    // 3 s de compte à rebours + 30 s de session ≈ 330 images de 100 ms.
    await playUntilVisible(page, '#results', 450);
    await expect(page.locator('#results-score')).not.toBeEmpty();
    expect(await isLocked(page)).toBe(false);

    await page.click('#results-menu');
    await expect(page.locator('#history-empty')).toBeHidden();
    await expect(page.locator('#history tr:has(td)')).toHaveCount(1);
  });

  test('la pause gèle le chrono et la reprise repart', async ({ page }) => {
    await page.goto('./');
    await page.click('button[data-mode="tracking"]');
    await clickToLock(page);
    await advance(page, 50); // fin du compte à rebours, ~2 s de jeu
    await expect(page.locator('#countdown')).toBeHidden();

    await page.evaluate(() => document.exitPointerLock());
    await expect(page.locator('#paused')).toBeVisible();
    const frozen = await page.textContent('#hud-time');
    await advance(page, 30);
    expect(await page.textContent('#hud-time')).toBe(frozen);

    await clickToLock(page);
    await expect(page.locator('#paused')).toBeHidden();
    await advance(page, 20);
    expect(await page.textContent('#hud-time')).not.toBe(frozen);

    await playUntilVisible(page, '#results', 400);
  });
});
