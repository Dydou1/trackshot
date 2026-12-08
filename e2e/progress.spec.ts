import { readFile } from 'node:fs/promises';
import { test, expect } from './fixtures';

const entry = (day: number, mode: string, score: number, cm360: number) => ({
  date: `2026-11-${String(day).padStart(2, '0')}T18:00:00.000Z`,
  mode,
  score,
  cm360,
  verdict: 'balanced',
});

const HISTORY = [
  entry(6, 'flick', 62, 40),
  entry(5, 'finder', 70, 38.5),
  entry(4, 'flick', 55, 40),
  entry(3, 'tracking', 48, 40),
  entry(2, 'finder', 66, 41),
  entry(1, 'flick', 50, 42),
];

test.describe('Page Progression', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('./');
    await page.evaluate((h) => localStorage.setItem('trackshot.history', JSON.stringify(h)), HISTORY);
    await page.reload();
    await page.click('#open-progress');
    await expect(page.locator('#progress')).toBeVisible();
  });

  test('affiche les tuiles, les courbes et le tableau', async ({ page }) => {
    await expect(page.locator('#progress-tiles')).toContainText('6');
    // 3 flick + 2 assistant (1 tracking ne suffit pas pour tracer une courbe).
    await expect(page.locator('#progress-charts .chart-dot')).toHaveCount(5);
    await expect(page.locator('#progress-table tr:has(td)')).toHaveCount(6);
  });

  test('exporte les données en JSON', async ({ page }) => {
    const [download] = await Promise.all([page.waitForEvent('download'), page.click('#progress-export')]);
    expect(download.suggestedFilename()).toMatch(/^trackshot-\d{4}-\d{2}-\d{2}\.json$/);
    const data = JSON.parse(await readFile(await download.path(), 'utf8')) as { app: string; history: unknown[] };
    expect(data.app).toBe('trackshot');
    expect(data.history).toHaveLength(6);
  });

  test('importe un fichier piégé sans exécuter son contenu', async ({ page }) => {
    const trap = {
      app: 'trackshot',
      version: 1,
      settings: { gameId: 'cs2', value: 1.5, dpi: 800, fov: 106 },
      history: [
        entry(7, 'precision', 71, 30), // valide et nouvelle
        { ...entry(8, 'flick', 50, 40), verdict: '<img src=x onerror="window.__pwned=1">' },
        { ...entry(9, '<script>window.__pwned=1</script>', 50, 40) },
        { ...entry(10, 'flick', -3, Number.NaN) },
        HISTORY[0], // doublon
      ],
    };
    await page.setInputFiles('#progress-file', {
      name: 'piege.json',
      mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify(trap)),
    });
    await expect(page.locator('#progress-message')).toContainText('1 session(s) ajoutée(s), 4 ignorée(s)');
    await expect(page.locator('#progress-table tr:has(td)')).toHaveCount(7);
    expect(await page.evaluate(() => (window as unknown as { __pwned?: number }).__pwned)).toBeUndefined();
    expect(await page.locator('#progress img, #progress script').count()).toBe(0);

    await page.click('#progress-close');
    await expect(page.locator('#game')).toHaveValue('cs2');
  });

  test('refuse un fichier qui n’est pas un export Trackshot', async ({ page }) => {
    await page.setInputFiles('#progress-file', {
      name: 'autre.json',
      mimeType: 'application/json',
      buffer: Buffer.from('{"hello":"world"}'),
    });
    await expect(page.locator('#progress-message')).toContainText("n'est pas un export Trackshot");
    await page.setInputFiles('#progress-file', { name: 'casse.json', mimeType: 'application/json', buffer: Buffer.from('{oups') });
    await expect(page.locator('#progress-message')).toContainText("n'est pas un JSON valide");
    await expect(page.locator('#progress-table tr:has(td)')).toHaveCount(6);
  });
});
