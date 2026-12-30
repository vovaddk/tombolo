import { expect, test } from '@playwright/test';
import { complaints, open, visit } from './helpers.ts';

test.use({ reducedMotion: 'reduce' });

test('says what is missing, next to the field and in a list', async ({ page }) => {
  await open(page);
  await visit(page, 'ask');
  await page.getByRole('button', { name: 'Order this map' }).click();
  await expect(page.getByLabel('Drawn for')).toBeFocused();
  await expect(page.locator('#errors')).toContainText('2 answers need another look');
  await expect(page.getByLabel('Drawn for')).toHaveAccessibleDescription(/Write your name/);
  await page.getByLabel('Drawn for').fill('Ada');
  await expect(page.locator('#name-error')).toHaveText('');
  await page
    .locator('#errors')
    .getByRole('link', { name: /Write your email/ })
    .click();
  await expect(page.getByLabel('Reply to')).toBeFocused();
  await page.keyboard.type('ada@');
  await expect(page.locator('#email-error')).toContainText('looks incomplete');
  await page.getByLabel('Needed by').fill('2020-01-01');
  await page.getByRole('button', { name: 'Order this map' }).click();
  await expect(page.locator('#date-error')).toContainText('less than three weeks');
});

test('carries the map, sends nothing and says so', async ({ page }) => {
  const list = complaints(page);
  const outside: string[] = [];
  page.on('request', (request) => {
    if (!request.url().startsWith('http://127.0.0.1:') && !/^(blob|data):/.test(request.url())) outside.push(request.url());
    if (request.method() !== 'GET') outside.push(request.method());
  });
  await open(page, '?coast=morrow&step=30');
  await visit(page, 'ask');
  await page.getByLabel('Drawn for').fill('Ada');
  await page.getByLabel('Reply to').fill('ada@example.com');
  await page.getByLabel(/A real place/).check();
  await page.getByRole('button', { name: 'Order this map' }).click();
  await expect(page.getByLabel('Which place')).toBeFocused();
  await page.getByLabel('Which place').fill('Isle of May');
  await page.keyboard.press('Enter');
  await expect(page.locator('#done')).toBeFocused();
  await expect(page.getByRole('heading', { name: 'Nothing was sent' })).toBeVisible();
  await expect(page.locator('#spec')).toContainText('Morrow Sound');
  await expect(page.locator('#spec')).toContainText('Contour step: 30 m');
  await expect(page.locator('#spec')).toContainText('Place: Isle of May');
  expect(page.url()).not.toContain('Ada');
  await page.getByRole('button', { name: 'Back to the form' }).click();
  await expect(page.getByLabel('Drawn for')).toHaveValue('Ada');
  expect(outside).toEqual([]);
  expect(list).toEqual([]);
});
