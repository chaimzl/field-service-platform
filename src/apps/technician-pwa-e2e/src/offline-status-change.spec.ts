import { expect, test } from '@playwright/test';
import { ApiClient, signIn } from '@field-service/shared/util-e2e';

test('a status change made without reception is kept and sent when reception returns', async ({ page, context, request }) => {
  // The dispatcher assigns a fresh event to the technician.
  // עברית: הסדרן מקצה אירוע חדש לטכנאי.
  const dispatcher = await ApiClient.signIn(request, 'shira.levi');
  const eventId = await dispatcher.createIncomingEvent();
  await dispatcher.assign(eventId, 'samer');

  await signIn(page, 'samer.k');
  await page.getByRole('link', { name: new RegExp(eventId) }).click();
  const statusPill = page.locator('fs-event-execution-page fs-status-pill');
  const startWork = page.getByRole('button', { name: 'התחלת טיפול' }).and(page.locator(':visible'));
  await expect(statusPill).toHaveText('מוקצה');

  // Opening the event tells the server that the technician saw it. Wait for that, so nothing else is in flight.
  // עברית: פתיחת האירוע מודיעה לשרת שהטכנאי ראה אותו (acknowledge). מחכים לכך, כדי ששום דבר אחר לא יהיה בדרך.
  await expect.poll(async () => (await dispatcher.getEvent(eventId)).acknowledged).toBe(true);

  // No reception: the app says so, and keeps working from the local copy.
  // עברית: אין קליטה (reception): האפליקציה אומרת זאת, וממשיכה לעבוד מהעותק המקומי (local copy).
  await context.setOffline(true);
  await expect(page.getByText('אין קליטה · עובדים מהעותק בטלפון')).toBeVisible();

  await startWork.click();
  await expect(page.locator('fs-event-execution-page header').first()).toContainText('ממתין לשליחה');
  await expect(page.locator('fs-status-history')).toContainText('מוקצה ← בטיפול');
  expect((await dispatcher.getEvent(eventId)).status).toBe('assigned');

  // Back in the list, the app shows that a change is waiting.
  // עברית: בחזרה לרשימה, האפליקציה מציגה ששינוי אחד ממתין לשליחה.
  await page.goBack();
  await expect(page.getByText('שינוי אחד ממתין לשליחה')).toBeVisible();

  // Reception returns: the queued change reaches the server without any action by the technician.
  // עברית: הקליטה חוזרת: השינוי שבתור מגיע לשרת בלי שום פעולה של הטכנאי.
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

test('signing out while a change is waiting asks first, and staying keeps the change', async ({ page, context, request }) => {
  const dispatcher = await ApiClient.signIn(request, 'shira.levi');
  const eventId = await dispatcher.createIncomingEvent();
  await dispatcher.assign(eventId, 'samer');

  await signIn(page, 'samer.k');

  // The profile page is opened once with reception, so the browser already has its code.
  // עברית: עמוד הפרופיל נפתח פעם אחת עם קליטה, כדי שהקוד שלו כבר יהיה בדפדפן.
  const profile = page.getByRole('link', { name: 'פרופיל' }).and(page.locator(':visible'));
  const signOutOnProfile = page.locator('fs-profile-page').getByRole('button', { name: 'יציאה' });
  const signOutOnTopBar = page.locator('fs-top-bar').getByRole('button', { name: 'יציאה' });
  await profile.click();
  await expect(signOutOnProfile).toBeVisible();
  await page.goBack();

  await page.getByRole('link', { name: new RegExp(eventId) }).click();
  await expect.poll(async () => (await dispatcher.getEvent(eventId)).acknowledged).toBe(true);

  await context.setOffline(true);
  await page.getByRole('button', { name: 'התחלת טיפול' }).and(page.locator(':visible')).click();
  await expect(page.locator('fs-status-history')).toContainText('מוקצה ← בטיפול');

  // Signing out would erase the change that could not be sent, so the app asks.
  // עברית: יציאה הייתה מוחקת את השינוי שלא הצליח להישלח, ולכן האפליקציה שואלת.
  // Both sign-out buttons ask: the one in the top bar and the one on the profile page.
  // עברית: שני כפתורי היציאה שואלים: זה שבסרגל העליון וזה שבעמוד הפרופיל.
  for (const signOut of [signOutOnTopBar, signOutOnProfile]) {
    await profile.click();
    await signOut.click();
    await expect(page.getByRole('heading', { name: 'יש שינויים שלא נשלחו' })).toBeVisible();
    await expect(page.getByText('שינוי אחד עדיין לא נשלח')).toBeVisible();

    await page.getByRole('button', { name: 'להישאר מחובר' }).click();
    await expect(page).not.toHaveURL(/login/);
  }
  expect((await dispatcher.getEvent(eventId)).status).toBe('assigned');

  // The technician stayed, so the change is still here and reaches the server when reception returns.
  // עברית: הטכנאי נשאר, ולכן השינוי עדיין כאן ומגיע לשרת כשהקליטה חוזרת.
  await context.setOffline(false);
  await expect.poll(async () => (await dispatcher.getEvent(eventId)).status).toBe('inProgress');
});
