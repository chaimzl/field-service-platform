import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { workspaceRoot } from '@nx/devkit';
import { expect, test, type APIRequestContext } from '@playwright/test';
import { signIn } from '@field-service/shared/util-e2e';

const BACKEND = 'https://localhost:5180';
const AGENT = 'https://localhost:5190';

/**
 * The key of a development source, read from the Agent's own settings so it is written in one place.
 * עברית: המפתח של מקור פיתוח, נקרא מההגדרות של ה-Agent עצמו כדי שיהיה כתוב במקום אחד.
 */
function sourceKey(): string {
  const settings = JSON.parse(readFileSync(join(workspaceRoot, 'server/src/FieldService.Agent/appsettings.Development.json'), 'utf8'));
  return settings.Agent.Sources[0].ApiKey;
}

/**
 * Reports to the Agent the way an external source does, and waits until the Agent says the report
 * was delivered. Returns the id of the event the Backend created.
 * עברית: מדווח ל-Agent כמו שמקור חיצוני עושה, ומחכה עד שה-Agent אומר שהדיווח נמסר.
 * מחזיר את המזהה של האירוע שה-Backend יצר.
 */
async function reportFromSource(request: APIRequestContext, title: string): Promise<string> {
  const headers = { 'X-Api-Key': sourceKey() };
  const accepted = await request.post(`${AGENT}/ingress/v1/events`, {
    headers,
    data: {
      externalEventId: `E2E-${Date.now()}`,
      title,
      description: 'דווח על ידי בדיקת המערכת',
      location: { address: 'רחוב הבדיקה 1', latitude: 32.17, longitude: 34.91 },
      fields: [{ label: 'לחץ', value: '1.2 בר', abnormal: true }],
    },
  });

  // 202: the Agent stored the report and took responsibility for it. No event exists yet.
  // עברית: 202: ה-Agent שמר את הדיווח ולקח עליו אחריות. עדיין לא קיים אירוע.
  expect(accepted.status()).toBe(202);
  const { receiptId } = await accepted.json();

  let eventId = '';
  await expect
    .poll(async () => {
      const receipt = await (await request.get(`${AGENT}/ingress/v1/receipts/${receiptId}`, { headers })).json();
      eventId = receipt.eventId ?? '';
      return receipt.status;
    })
    .toBe('delivered');
  return eventId;
}

test('a report from a source reaches both screens in real time, through the Agent and the Backend', async ({ page, browser, request }) => {
  // A dispatcher and a technician are both looking at their screens. Neither page is reloaded below.
  // עברית: סדרן וטכנאי מסתכלים שניהם על המסכים שלהם. אף אחד מהדפים לא נטען מחדש בהמשך.
  await signIn(page, 'shira.levi');
  await expect(page.getByRole('status', { name: 'מצב חיבור: חי' })).toBeVisible();

  // The data flow is what is tested here, so the technician's page runs without its service worker.
  // עברית: מה שנבדק כאן הוא זרימת הנתונים, ולכן הדף של הטכנאי רץ בלי ה-service worker שלו.
  const phone = await browser.newContext({ baseURL: `${BACKEND}/technician/`, ignoreHTTPSErrors: true, serviceWorkers: 'block' });
  const technicianPage = await phone.newPage();
  await signIn(technicianPage, 'igor.s');

  const title = `בדיקת מערכת ${Date.now()}`;
  const eventId = await reportFromSource(request, title);

  // Source -> Agent -> Backend -> hub -> dispatcher: the event and its notification appear on their own.
  // עברית: מקור -> Agent -> Backend -> hub -> סדרן: האירוע וההתראה עליו מופיעים מעצמם.
  const row = page.getByRole('link', { name: new RegExp(eventId) });
  await expect(row).toBeVisible();
  await expect(row).toContainText(title);
  await expect(page.locator('fs-notification-toasts')).toContainText(title);

  await row.click();
  await page.getByRole('button', { name: 'הקצאה לטכנאי' }).click();
  await page.getByRole('radio', { name: /איגור שפירא/ }).click();
  await page.getByRole('button', { name: 'הקצאה לאיגור שפירא' }).click();
  const dispatcherStatus = page.locator('fs-event-detail-page fs-status-pill');
  await expect(dispatcherStatus).toHaveText('מוקצה');

  // Dispatcher -> Backend -> hub -> technician: the assignment appears on the phone.
  // עברית: סדרן -> Backend -> hub -> טכנאי: ההקצאה מופיעה בטלפון.
  await technicianPage.getByRole('link', { name: new RegExp(eventId) }).click();
  await technicianPage.getByRole('button', { name: 'התחלת טיפול' }).and(technicianPage.locator(':visible')).click();

  // Technician -> Backend -> hub -> dispatcher: the open event changes in front of the dispatcher.
  // עברית: טכנאי -> Backend -> hub -> סדרן: האירוע הפתוח משתנה מול עיני הסדרן.
  await expect(dispatcherStatus).toHaveText('בטיפול');
  await expect(page.locator('fs-status-history')).toContainText('מוקצה ← בטיפול');

  await phone.close();
});
