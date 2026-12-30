import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import { complaints, open, picture, ready, visit } from './helpers.ts';

test.use({ reducedMotion: 'reduce' });

test('the names on the map lead to its places', async ({ page }) => {
  const list = complaints(page);
  await open(page);
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Every line here is the edge of a wooden sheet');
  const names = page.getByRole('navigation', { name: 'Places on the map' }).getByRole('link');
  await expect(names).toHaveText(['Choose a coast', 'What the steps leave out', 'Lift the sheets', 'How it is cut', 'What it costs', 'Order']);
  for (const [name, view, id] of [
    ['Choose a coast', /from the side/, 'coast'],
    ['What the steps leave out', /sawn open/, 'lost'],
    ['Lift the sheets', /lifted apart/, 'lift'],
    ['How it is cut', /laid flat/, 'cut'],
  ] as const) {
    await names.filter({ hasText: name }).click();
    await expect(picture(page)).toHaveAccessibleName(view);
    await ready(page);
    await page.locator(`#${id}`).getByRole('link', { name: 'Whole map' }).click();
    await expect(picture(page)).toHaveAccessibleName(/straight above/);
  }
  await names.filter({ hasText: 'Order' }).click();
  await expect(page.getByRole('heading', { name: 'Order this map' })).toBeInViewport();
  expect(list).toEqual([]);
});

for (const [width, height] of [
  [1440, 900],
  [768, 1024],
  [390, 844],
  [320, 640],
]) {
  test(`names lie inside a window of ${width} by ${height} and clear of each other`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    for (const query of ['', '?coast=ketter&step=20', '?coast=n41']) {
      await open(page, query);
      const boxes = await page.locator('#names a, #say-box').evaluateAll((all) =>
        all.map((element) => {
          const { x, y, width: w, height: h } = element.getBoundingClientRect();
          return { name: element.id || element.getAttribute('href'), x, y, r: x + w, b: y + h };
        }),
      );
      expect(boxes).toHaveLength(7);
      boxes.forEach((a, i) => {
        expect(a.x, `${a.name} ${query}`).toBeGreaterThanOrEqual(0);
        expect(a.y, `${a.name} ${query}`).toBeGreaterThanOrEqual(0);
        expect(a.r, `${a.name} ${query}`).toBeLessThanOrEqual(width);
        expect(a.b, `${a.name} ${query}`).toBeLessThanOrEqual(height);
        for (const b of boxes.slice(i + 1)) {
          const meet = a.x < b.r - 1 && b.x < a.r - 1 && a.y < b.b - 1 && b.y < a.b - 1;
          expect(meet, `${a.name} and ${b.name} ${query}`).toBe(false);
        }
      });
    }
  });
}

test('another coast changes the map, the numbers and the address', async ({ page }) => {
  await open(page);
  await visit(page, 'coast');
  await page.getByText('Vennick Head').click();
  await expect(page.locator('#order-title')).toHaveText('Vennick Head');
  await expect(page).toHaveURL(/coast=vennick/);
  await page.getByLabel('Scale', { exact: true }).selectOption('40000');
  await expect(page.locator('.block')).toContainText('1:40\u00a0000');
  await page.getByLabel('New sheet every').selectOption('20');
  await expect(page.locator('#steepness')).toContainText('8 times as steep');
  await expect(page.locator('#advice')).toContainText('Spiky');
  await expect(page).toHaveURL(/scale=40000.*step=20/);
  const address = page.url();
  await page.goto('about:blank');
  await page.goto(address);
  await ready(page);
  await expect(page.locator('#order-title')).toHaveText('Vennick Head');
  await expect(page.locator('#step')).toHaveValue('20');
  await expect(page.locator('#scale')).toHaveValue('40000');

  await visit(page, 'coast');
  await page.getByRole('button', { name: 'Another coast' }).click();
  await expect(page).toHaveURL(/coast=n\d+/);
  await expect(page.locator('#about')).toContainText('made up from that number');
});

test('the settings are a legend: each symbol follows its value, by keyboard too', async ({ page }) => {
  await open(page);
  await visit(page, 'coast');
  const form = page.getByRole('form', { name: 'Settings of the map' });
  await expect(form.getByRole('combobox')).toHaveCount(6);
  for (const [name, id] of [
    ['Scale', 'scale'],
    ['New sheet every', 'step'],
    ['Sheet thickness', 'thickness'],
    ['Wood', 'woods'],
    ['Sea floor', 'sea'],
    ['Smallest piece kept', 'least'],
  ]) {
    const select = form.getByRole('combobox', { name, exact: true });
    const sign = page.locator(`[data-sign="${id}"]`);
    const [before, value] = [await sign.innerHTML(), await select.inputValue()];
    await select.focus();
    await page.keyboard.press('ArrowUp');
    if ((await select.inputValue()) === value) await page.keyboard.press('ArrowDown');
    await expect(select).not.toHaveValue(value);
    expect(await sign.innerHTML(), name).not.toBe(before);
    await ready(page);
  }
});

test('nonsense in the address falls back to the first map', async ({ page }) => {
  const list = complaints(page);
  await open(page, '?coast=atlantis&at=x,y&km=9e9&scale=1&step=-4&mm=NaN&sea=99&wood=%3Cscript%3E');
  await expect(page.locator('#order-title')).toHaveText('Orrin Isle');
  expect(list).toEqual([]);
});

test('the frame on the chart moves by mouse and by keyboard', async ({ page }) => {
  await open(page);
  await visit(page, 'coast');
  const frame = page.locator('#window');
  await frame.scrollIntoViewIfNeeded();
  const before = await frame.getAttribute('aria-label');
  const box = (await frame.boundingBox())!;
  await page.mouse.move(box.x + 40, box.y + 40);
  await page.mouse.down();
  await page.mouse.move(box.x + 65, box.y + 60, { steps: 4 });
  await page.mouse.up();
  await expect(frame).not.toHaveAttribute('aria-label', before!);
  await ready(page);
  await frame.focus();
  const width = await page.locator('#ground-out').textContent();
  await page.keyboard.press('ArrowLeft');
  await page.keyboard.press('-');
  await expect(page.locator('#ground-out')).not.toHaveText(width!);
  await ready(page);
  await expect(page).toHaveURL(/km=/);
});

test('the saw moves, sheets can be picked and turned', async ({ page }) => {
  const list = complaints(page);
  await open(page);
  await visit(page, 'lost');
  const saw = page.getByRole('slider', { name: /Move the saw/ });
  await expect(page.locator('#mark')).toHaveText('43 m missing');
  await expect(saw).toHaveAttribute('aria-valuetext', /43 m missing at the highest point/);
  const at = await saw.getAttribute('aria-valuetext');
  await saw.focus();
  await page.keyboard.press('ArrowRight');
  await expect(saw).not.toHaveAttribute('aria-valuetext', at!);
  for (let i = 0; i < 4; i++) await page.keyboard.press('PageUp');
  await ready(page);
  await expect(page.locator('#mark')).not.toHaveText('43 m missing');

  await visit(page, 'lift');
  const sheets = page.getByRole('group', { name: 'Sheets by height in metres' }).getByRole('button');
  await expect(sheets).toHaveCount(10);
  await sheets.filter({ hasText: /^40$/ }).click();
  await expect(page.locator('#sheet-note')).toContainText('40 m: birch');
  await expect(sheets.filter({ hasText: /^40$/ })).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button', { name: 'Turn left' }).click();
  await ready(page);
  await sheets.filter({ hasText: /^40$/ }).click();
  await expect(page.locator('#sheet-note')).toContainText('The number beside a sheet');
  expect(list).toEqual([]);
});

test('the cutting file has the size of the boards in millimetres', async ({ page }) => {
  await open(page);
  await visit(page, 'cut');
  await page.getByLabel('Boards of').selectOption('m');
  await ready(page);
  await expect(page.locator('.bench')).toContainText(/on \d+ boards/);
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Download the cutting file' }).click()]);
  expect(download.suggestedFilename()).toBe('tombolo-orrin-1-25000.svg');
  const file = readFileSync(await download.path(), 'utf8');
  expect(file).toMatch(/^<\?xml|^<svg/);
  expect(file).toMatch(/width="[\d.]+mm" height="[\d.]+mm"/);
  expect(file).toContain('#ff0000');
  expect(file).toContain('#0000ff');
});

test('the picture stays within its budget, for the largest stack too', async ({ page }) => {
  for (const query of ['', '?coast=ketter&step=10&sea=3&km=14&scale=25000&least=20']) {
    await open(page, query);
    for (const id of ['top', 'lost', 'lift', 'cut']) {
      await visit(page, id);
      const [calls, triangles] = (await picture(page).getAttribute('data-cost'))!.split(' ').map(Number);
      expect(calls, `${id} ${query}`).toBeLessThanOrEqual(40);
      expect(triangles, `${id} ${query}`).toBeLessThanOrEqual(600_000);
    }
  }
  const size = await picture(page).evaluate((canvas: HTMLCanvasElement) => canvas.width * canvas.height);
  expect(size).toBeLessThanOrEqual(4.3e6);
});

test.describe('moving', () => {
  test.use({ reducedMotion: 'no-preference' });
  test('scrolling carries the map from place to place', async ({ page }) => {
    // The light comes up over at least 15 frames, and a frame drawn on a busy processor can take two seconds.
    test.slow();
    const list = complaints(page);
    await page.goto('./');
    await ready(page, 90_000);
    await page.evaluate(() => scrollTo({ top: innerHeight * 0.75, behavior: 'instant' }));
    await expect(picture(page)).toHaveAccessibleName(/from the side/);
    await expect(page.locator('#names')).toHaveCSS('opacity', '0');
    await page.getByRole('link', { name: 'Lift the sheets' }).focus();
    await expect.poll(() => page.evaluate(() => scrollY)).toBe(0);
    await ready(page, 90_000);
    await expect(page.locator('#names')).toHaveCSS('opacity', '1');
    expect(list).toEqual([]);
  });
});
