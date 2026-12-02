import { expect, test } from '@playwright/test';
import { ApiClient, signIn } from '@field-service/shared/util-e2e';

test('a new event reaches the dispatcher in real time and can be assigned to a technician', async ({ page, request }) => {
  await signIn(page, 'shira.levi');
  await expect(page.getByRole('heading', { name: /אירועים פעילים/ })).toBeVisible();
  await expect(page.getByRole('status', { name: 'מצב חיבור: חי' })).toBeVisible();

  // An event arrives from a source while the dispatcher is looking at the queue.
  // עברית: אירוע מגיע ממקור (source) בזמן שהסדרן מסתכל על התור (queue).
  const api = await ApiClient.signIn(request, 'shira.levi');
  const eventId = await api.createIncomingEvent();

  const row = page.getByRole('link', { name: new RegExp(eventId) });
  await expect(row).toBeVisible();
  await expect(row).toContainText('נכנס עכשיו');

  await row.click();
  await expect(page.locator('fs-event-detail-page fs-status-pill')).toHaveText('חדש');

  // "Close" exists but is not available for an event nobody started working on.
  // עברית: כפתור הסגירה קיים, אבל אינו זמין לאירוע שאף אחד עוד לא התחיל לטפל בו.
  await expect(page.getByRole('button', { name: 'סגירת אירוע' })).toBeDisabled();

  await page.getByRole('button', { name: 'הקצאה לטכנאי' }).click();
  await page.getByRole('radio', { name: /אבי לוי/ }).click();
  await page.getByRole('button', { name: 'הקצאה לאבי לוי' }).click();

  await expect(page.locator('fs-event-detail-page fs-status-pill')).toHaveText('מוקצה');
  await expect(page.locator('fs-status-history')).toContainText('חדש ← מוקצה · לאבי לוי');
  expect((await api.getEvent(eventId)).assignee?.id).toBe('avi');
});

test('a technician cannot enter the dispatcher console', async ({ page }) => {
  await page.goto('/login');
  await page.getByLabel('שם משתמש').fill('yossi.a');
  await page.getByLabel('סיסמה').fill(process.env['E2E_PASSWORD'] ?? '1234');
  await page.getByRole('button', { name: 'כניסה' }).click();

  await expect(page.getByText('המשתמש הזה אינו סדרן')).toBeVisible();
  await expect(page).toHaveURL(/login/);
});
