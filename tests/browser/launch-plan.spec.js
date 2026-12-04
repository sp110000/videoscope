import { test, expect } from '@playwright/test';
import { auditView } from '../helpers/a11y.js';

// Synthetic records, created through the app's own action layer; test data only.
test('plan de lanzamiento: tres huecos, una decisión confirmada avanza paso a paso y enlaza al siguiente', async ({ page }) => {
  await page.goto('/#growth');
  await expect(page.locator('#launch-plan .launch-empty')).toHaveCount(3);
  const ids = await page.evaluate(async () => {
    const { perform } = await import('./js/action-runner.js');
    const { saved: [d] } = await perform('decision.create', { title: '[PRUEBA] Primer video' });
    return d.id;
  });
  await expect(page.locator('#launch-plan')).toContainText('Decisiones propuestas sin confirmar');
  await page.evaluate(async id => {
    const { perform } = await import('./js/action-runner.js');
    const { listRecords } = await import('./js/db.js');
    for (const text of ['Formato corto', 'Formato largo']) await perform('decision.add-option', { id, text });
    const d = (await listRecords('decision')).find(x => x.id === id);
    await perform('decision.edit', { id, question: '¿Qué formato?', chosen: d.options[0].id, reason: 'Más barato de producir', hypothesis: 'El corto retiene más', expected: 'Retención > 50 %' });
    await perform('decision.confirm', { id });
  }, ids);
  const slot = page.locator('#launch-plan .launch-slot').first();
  await expect(slot).toContainText('Video 1 · 2 de 6 pasos');
  await expect(slot).toContainText('Esperado: Retención > 50 %');
  await expect(slot.locator('a')).toHaveAttribute('href', '#decisions');
  await expect(page.locator('#launch-plan .launch-empty')).toHaveCount(2);
  expect(await auditView(page, { targets: true })).toEqual([]);
});
