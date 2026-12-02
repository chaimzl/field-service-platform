import { expect, test } from '@playwright/test';
import { ApiClient, signIn } from '@field-service/shared/util-e2e';

test('a status change made without reception is kept and sent when reception returns', async ({ page, context, request }) => {
  // The dispatcher assigns a fresh event to the technician.
  const dispatcher = await ApiClient.signIn(request, 'shira.levi');
  const eventId = await dispatcher.createIncomingEvent();
  await dispatcher.assign(eventId, 'samer');

  await signIn(page, 'samer.k');
  await page.getByRole('link', { name: new RegExp(eventId) }).click();
  const statusPill = page.locator('fs-event-execution-page fs-status-pill');
  const startWork = page.getByRole('button', { name: 'התחלת טיפול' }).and(page.locator(':visible'));
  await expect(statusPill).toHaveText('מוקצה');

  // Opening the event tells the server that the technician saw it. Wait for that, so nothing else is in flight.
  await expect.poll(async () => (await dispatcher.getEvent(eventId)).acknowledged).toBe(true);

  // No reception: the app says so, and keeps working from the local copy.
  await context.setOffline(true);
  await expect(page.getByText('אין קליטה · עובדים מהעותק בטלפון')).toBeVisible();

  await startWork.click();
  await expect(page.locator('fs-event-execution-page header').first()).toContainText('ממתין לשליחה');
  await expect(page.locator('fs-status-history')).toContainText('מוקצה ← בטיפול');
  expect((await dispatcher.getEvent(eventId)).status).toBe('assigned');

  // Back in the list, the app shows that a change is waiting.
  await page.goBack();
  await expect(page.getByText('שינוי אחד ממתין לשליחה')).toBeVisible();

  // Reception returns: the queued change reaches the server without any action by the technician.
  await context.setOffline(false);
  await expect(page.getByText('שינוי אחד ממתין לשליחה')).toBeHidden();
  await expect.poll(async () => (await dispatcher.getEvent(eventId)).status).toBe('inProgress');
});

test('a technician sees only the events assigned to them', async ({ page, request }) => {
  const dispatcher = await ApiClient.signIn(request, 'shira.levi');
  const mine = await dispatcher.createIncomingEvent();
  const someoneElses = await dispatcher.createIncomingEvent();
  await dispatcher.assign(mine, 'samer');
  await dispatcher.assign(someoneElses, 'avi');

  await signIn(page, 'samer.k');

  await expect(page.getByRole('link', { name: new RegExp(mine) })).toBeVisible();
  await expect(page.getByRole('link', { name: new RegExp(someoneElses) })).toHaveCount(0);
});
