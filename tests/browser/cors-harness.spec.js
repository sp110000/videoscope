import { test, expect } from '@playwright/test';

test('CSP del sitio bloquea un origen no autorizado antes de la petición', async ({ page }) => {
  const errors = [];
  page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
  await page.goto('/');
  const result = await page.evaluate(async () => {
    try {
      await fetch('http://127.0.0.1:4174/rss.xml', { mode: 'cors', credentials: 'omit' });
      return 'readable';
    } catch (error) { return error.name; }
  });
  expect(result).toBe('TypeError');
  expect(errors.some(message => /Content Security Policy|connect-src/i.test(message))).toBeTruthy();
});

test('un origen sin Access-Control-Allow-Origin falla por CORS sin que CSP lo enmascare', async ({ page }) => {
  await page.goto('about:blank');
  const result = await page.evaluate(async () => {
    try {
      await fetch('http://127.0.0.1:4174/rss.xml', { mode: 'cors', credentials: 'omit' });
      return 'readable';
    } catch (error) { return error.name; }
  });
  expect(result).toBe('TypeError');
});
