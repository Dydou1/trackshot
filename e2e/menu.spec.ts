import { test, expect } from './fixtures';

test.describe('Menu', () => {
  test('affiche le menu sans erreur et applique les préréglages de FOV', async ({ page }) => {
    await page.goto('./');
    await expect(page).toHaveTitle(/Trackshot/);
    await expect(page.locator('#menu')).toBeVisible();
    await expect(page.locator('#history-empty')).toBeVisible();

    await page.selectOption('#game', 'fortnite');
    await expect(page.locator('#fov')).toHaveValue('80');
    await page.selectOption('#game', 'battlefield');
    await expect(page.locator('#fov')).toHaveValue('110');
    await page.selectOption('#game', 'valorant');
    await expect(page.locator('#fov')).toHaveValue('103');
  });

  test('calcule le cm/360 et conserve les réglages après rechargement', async ({ page }) => {
    await page.goto('./');
    await page.selectOption('#game', 'valorant');
    await page.fill('#value', '0.4');
    await page.fill('#dpi', '800');
    // Valorant : 2,54 × 360 / (800 × 0,4 × 0,07) = 40,8 cm/360
    await expect(page.locator('#cm360')).toContainText('40.8');

    await page.reload();
    await expect(page.locator('#value')).toHaveValue('0.4');
    await expect(page.locator('#dpi')).toHaveValue('800');
  });

  test('ignore des réglages piégés dans le localStorage', async ({ page }) => {
    await page.goto('./');
    await page.evaluate(() => {
      localStorage.setItem('trackshot.settings', '{"gameId":"<img src=x>","value":"NaN","dpi":-5,"fov":null}');
      localStorage.setItem('trackshot.history', '{"not":"an array"}');
    });
    await page.reload();
    await expect(page.locator('#game')).toHaveValue('valorant');
    await expect(page.locator('#dpi')).toHaveValue('800');
    await expect(page.locator('#history-empty')).toBeVisible();
  });
});
