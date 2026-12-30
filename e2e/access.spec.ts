import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { open, visit } from './helpers.ts';

test.use({ reducedMotion: 'reduce' });

test('axe finds nothing at any place', async ({ page }) => {
  test.slow();
  await open(page);
  for (const id of ['top', 'coast', 'lost', 'lift', 'cut', 'order']) {
    await visit(page, id);
    const { violations } = await new AxeBuilder({ page }).analyze();
    expect(
      violations.map(({ id: rule, nodes }) => `${rule}: ${nodes.map((node) => node.target).join(' | ')}`),
      id,
    ).toEqual([]);
  }
});

test('axe finds nothing in the form with mistakes, nor after it', async ({ page }) => {
  await open(page);
  await visit(page, 'ask');
  const look = async () => (await new AxeBuilder({ page }).include('#ask').analyze()).violations.map(({ id }) => id);
  await page.getByRole('button', { name: 'Order this map' }).click();
  await expect(page.locator('#errors')).toBeVisible();
  expect(await look()).toEqual([]);
  await page.getByLabel('Drawn for').fill('Ada');
  await page.getByLabel('Reply to').fill('ada@example.com');
  await page.keyboard.press('Enter');
  await expect(page.locator('#done')).toBeVisible();
  expect(await look()).toEqual([]);
});

test('nothing jumps while the page loads', async ({ page }) => {
  await page.addInitScript(() => {
    const sum = { value: 0 };
    Object.assign(window, { jumps: sum });
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries()) sum.value += (entry as unknown as { value: number }).value;
    }).observe({ type: 'layout-shift', buffered: true });
  });
  await open(page);
  expect(await page.evaluate(() => (window as unknown as { jumps: { value: number } }).jumps.value)).toBeLessThan(0.05);
});

test('nothing sticks out sideways', async ({ page }) => {
  await open(page);
  for (const width of [320, 390, 768, 1440]) {
    await page.setViewportSize({ width, height: 800 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), `at ${width}`).toBeLessThanOrEqual(0);
  }
});

test('the tab key goes through the names and shows where it is', async ({ page }) => {
  await open(page);
  await page.keyboard.press('Tab');
  await expect(page.getByRole('link', { name: 'Skip to choosing a coast' })).toBeFocused();
  for (const name of ['Choose a coast', 'What the steps leave out', 'Lift the sheets', 'How it is cut', 'What it costs', 'Order']) {
    await page.keyboard.press('Tab');
    const link = page.locator('#names a').filter({ hasText: name });
    await expect(link).toBeFocused();
    expect(await link.evaluate((element) => getComputedStyle(element).outlineStyle)).toBe('solid');
  }
});
