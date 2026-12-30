import { expect, test } from '@playwright/test';
import { complaints, open, picture, visit } from './helpers.ts';

test.describe('without WebGL', () => {
  test.use({ reducedMotion: 'reduce' });
  test('every place is drawn as a still picture', async ({ page }) => {
    const list = complaints(page);
    await page.addInitScript(() => {
      const real = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, kind: string, ...rest: unknown[]) {
        return kind.startsWith('webgl') ? null : Reflect.apply(real, this, [kind, ...rest]);
      } as typeof real;
    });
    await open(page);
    const colours = () =>
      picture(page).evaluate((canvas: HTMLCanvasElement) => {
        const { data } = canvas.getContext('2d')!.getImageData(0, 0, canvas.width, canvas.height);
        const seen = new Set<number>();
        for (let i = 0; i < data.length; i += 4 * 997) seen.add((data[i] << 16) | (data[i + 1] << 8) | data[i + 2]);
        return seen.size;
      });
    for (const id of ['top', 'coast', 'lost', 'lift', 'cut', 'order']) {
      await visit(page, id);
      expect(await colours(), id).toBeGreaterThan(4);
    }
    await visit(page, 'lost');
    await expect(page.locator('#mark')).toHaveText('43 m missing');
    await visit(page, 'lift');
    await page.getByRole('group', { name: 'Sheets by height in metres' }).getByRole('button').first().click();
    await expect(page.locator('#sheet-note')).toContainText('240 m: walnut');
    // Three.js reports the missing WebGL itself; the other line is about this test reading the canvas.
    expect(list.filter((line) => !/WebGL|willReadFrequently/.test(line))).toEqual([]);
  });
});

test.describe('without JavaScript', () => {
  test.use({ javaScriptEnabled: false });
  test('the page explains itself and shows the map', async ({ page }) => {
    await page.goto('./');
    await expect(page.locator('.poster')).toBeVisible();
    await expect(page.getByAltText('The sheets of the map lifted apart')).toBeVisible();
    await expect(page.locator('#coasts')).toBeHidden();
    for (const text of ['Tombolo makes relief maps of coasts', 'What it costs', 'invented for a portfolio'])
      await expect(page.locator('main')).toContainText(text);
  });
});
