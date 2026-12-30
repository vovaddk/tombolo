import { expect, type Page } from '@playwright/test';

/** Collects everything the browser complains about. Reading pixels back is slow only on a software screen. */
export function complaints(page: Page): string[] {
  const list: string[] = [];
  page.on('console', (message) => {
    if (['error', 'warning'].includes(message.type()) && !message.text().includes('ReadPixels')) list.push(message.text());
  });
  page.on('pageerror', (error) => list.push(error.message));
  return list;
}

export async function ready(page: Page, timeout?: number): Promise<void> {
  await expect(page.locator('html')).toHaveAttribute('data-busy', 'no', { timeout });
}

export async function open(page: Page, query = ''): Promise<void> {
  await page.goto(`./${query}`);
  await ready(page);
}

/** Goes to a place without the smooth ride, which takes long on a software screen. */
export async function visit(page: Page, id: string): Promise<void> {
  await page.evaluate(async (name) => {
    document.getElementById(name)!.scrollIntoView({ behavior: 'instant' });
    // The page answers a scroll in the next frame, and only then says that it is busy.
    for (let i = 0; i < 2; i++) await new Promise(requestAnimationFrame);
  }, id);
  await ready(page);
}

export const picture = (page: Page) => page.locator('#model');
