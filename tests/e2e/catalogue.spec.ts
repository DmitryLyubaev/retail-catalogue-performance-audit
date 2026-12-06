import { expect, test, type Page } from '@playwright/test';

const API = 'http://127.0.0.1:3445';

function countApiRequests(page: Page): () => number {
  let n = 0;
  page.on('request', (r) => {
    if (new URL(r.url()).pathname.startsWith('/api/')) n++;
  });
  return () => n;
}

test('the audited deep link renders page 3 of Footwear in stock with one API request', async ({ page, request }) => {
  const apiCount = countApiRequests(page);
  await page.goto('/?catalogue=large&category=footwear&availability=in_stock&page=3');
  await expect(page.getByTestId('product-row')).toHaveCount(24);

  const expected = await (
    await request.get(`${API}/api/products?catalogue=large&category=footwear&availability=in_stock&page=3`)
  ).json();
  await expect(page.getByTestId('results-count')).toHaveText(`${expected.total.toLocaleString('en-AU')} results`);
  await expect(page.getByTestId('pager')).toContainText(`Page 3 of ${Math.ceil(expected.total / 24)}`);
  await expect(page.getByTestId('product-row').first()).toContainText(expected.items[0].name);
  await expect(page.locator('table[data-loaded-request-id]')).toHaveCount(1);
  expect(apiCount()).toBe(1);
});

test('changing availability sends one request, drops it from the URL and resets to page 1', async ({ page }) => {
  await page.goto('/?catalogue=large&category=footwear&availability=in_stock&page=3');
  await expect(page.getByTestId('product-row')).toHaveCount(24);
  const apiCount = countApiRequests(page);

  await page.getByLabel('Availability').selectOption('all');
  await expect(page.getByTestId('pager')).toContainText('Page 1 of');
  expect(apiCount()).toBe(1);
  expect(page.url()).not.toContain('availability=');
  expect(page.url()).not.toContain('page=');
});

test('a slow earlier response never overwrites a newer selection', async ({ page }) => {
  let first = true;
  await page.route('**/api/products**', async (route) => {
    if (first) {
      first = false;
      await new Promise((r) => setTimeout(r, 1000));
    }
    await route.continue().catch(() => {}); // the client may have aborted it
  });
  await page.goto('/?catalogue=small&category=footwear');
  await page.getByLabel('Category').selectOption('outerwear');

  await expect(page.getByTestId('product-row').first()).toContainText('Outerwear');
  await page.waitForTimeout(1500); // let the delayed first response arrive (or be discarded)
  const categories = await page.getByTestId('product-category').allTextContents();
  expect(categories.length).toBeGreaterThan(0);
  expect(new Set(categories)).toEqual(new Set(['Outerwear']));
  expect(page.url()).toContain('category=outerwear');
});

test('a deep link past the last page explains itself instead of a broken pager', async ({ page }) => {
  await page.goto('/?catalogue=small&category=footwear&page=999');
  await expect(page.getByTestId('empty-page')).toContainText('No products on this page');
  await expect(page.getByTestId('pager')).toHaveCount(0);
  await page.getByTestId('empty-page').getByRole('link').click();
  await expect(page.getByTestId('pager')).toContainText('Page 1 of');
  expect(page.url()).not.toContain('page=');
});
