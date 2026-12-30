import { expect, test } from '@playwright/test';
import { complaints, open, visit } from './helpers.ts';

test.use({ reducedMotion: 'reduce' });

test('names are large enough for a thumb', async ({ page }) => {
  await open(page);
  for (const box of await page.locator('#names a').evaluateAll((all) => all.map((a) => a.getBoundingClientRect().toJSON()))) {
    expect(box.height).toBeGreaterThanOrEqual(44);
    expect(box.width).toBeGreaterThanOrEqual(44);
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.right).toBeLessThanOrEqual(390);
  }
});

test('the whole page works by touch', async ({ page }) => {
  const list = complaints(page);
  await open(page);
  await page.locator('#names a').filter({ hasText: 'Choose a coast' }).tap();
  await expect(page.getByRole('heading', { name: 'Choose a coast' })).toBeInViewport();
  await page.getByText('Ketter Skerries').tap();
  await expect(page.locator('#order-title')).toHaveText('Ketter Skerries');
  await visit(page, 'lift');
  const sheet = page.getByRole('group', { name: 'Sheets by height in metres' }).getByRole('button').filter({ hasText: /^0$/ });
  await sheet.tap();
  await expect(page.locator('#sheet-note')).toContainText('The shore, 0 m');
  expect(list).toEqual([]);
});

for (const width of [390, 320]) {
  test(`the way back and the measure cover nothing at ${width} pixels`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await open(page);
    const boxes = (id: string, ...parts: string[]) =>
      page.locator(`#${id}`).evaluate((place, all) => all.map((part) => place.querySelector(part)!.getBoundingClientRect().toJSON() as DOMRect), parts);
    for (const id of ['coast', 'lost', 'lift', 'cut']) {
      const [link, view] = await boxes(id, '.home', '.view');
      expect(link.height, id).toBeGreaterThanOrEqual(44);
      expect(link.bottom <= view.top || link.top >= view.bottom, id).toBe(true);
    }
    // In the last place it is the head of the title block.
    const [link, block] = await boxes('order', '.home', '.block');
    expect(Math.abs(link.bottom - block.top)).toBeLessThanOrEqual(1);
    await visit(page, 'lost');
    const [words, text] = await boxes('lost', '#mark p', '.summit');
    expect(words.left).toBeGreaterThanOrEqual(0);
    expect(words.right).toBeLessThanOrEqual(width);
    expect(words.top).toBeGreaterThan(text.bottom);
  });
}
