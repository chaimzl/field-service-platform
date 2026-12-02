import { expect, type APIRequestContext, type Page } from '@playwright/test';

/**
 * Helpers shared by the end-to-end tests.
 * The tests of each app run against the mock server (apps/mock-api), which keeps its state in memory,
 * so every test creates the event it needs instead of relying on the seed data.
 * signIn works through the page, so the system test (apps/system-e2e) uses it against the real Backend too;
 * ApiClient speaks to the mock server only.
 *
 * עברית: עזרים משותפים לבדיקות הקצה-לקצה.
 * הבדיקות של כל אפליקציה רצות מול שרת הדמה (apps/mock-api), ששומר את המצב שלו בזיכרון,
 * ולכן כל בדיקה יוצרת את האירוע שהיא צריכה במקום להסתמך על נתוני ה-seed.
 * signIn עובד דרך הדף, ולכן בדיקת המערכת (apps/system-e2e) משתמשת בו גם מול ה-Backend האמיתי;
 * ApiClient מדבר רק עם שרת הדמה.
 */
const MOCK_SERVER = 'http://localhost:3000';

/**
 * The password of every seeded user, the same in the mock server and in the Backend's demo data
 * (see apps/mock-api/src/seed.ts).
 * עברית: הסיסמה של כל משתמש seed, זהה בשרת הדמה ובנתוני ההדגמה של ה-Backend
 * (ראו apps/mock-api/src/seed.ts).
 */
const MOCK_PASSWORD = process.env['E2E_PASSWORD'] ?? '1234';

/**
 * Paths are relative ("login", not "/login"): each app lives under its own prefix, which is part of the base URL.
 * עברית: הנתיבים יחסיים ("login", לא "/login"): כל אפליקציה נמצאת תחת הקידומת שלה, שהיא חלק מכתובת הבסיס.
 */
export async function signIn(page: Page, username: string): Promise<void> {
  await page.goto('login');
  await page.getByLabel('שם משתמש').fill(username);
  await page.getByLabel('סיסמה').fill(MOCK_PASSWORD);
  await page.getByRole('button', { name: 'כניסה' }).click();
  await expect(page).not.toHaveURL(/login/);
}

const DISPATCHER_API = `${MOCK_SERVER}/dispatcher/api`;

/**
 * Calls the mock server's REST API as a dispatcher, for setting up and checking state behind the UI.
 * The request context keeps the session cookie like a browser; the XSRF-TOKEN cookie is repeated in a header.
 *
 * עברית: קורא ל-REST API של שרת הדמה בתור סדרן, כדי להכין ולבדוק מצב מאחורי הממשק.
 * ה-request context שומר את ה-cookie של הסשן כמו דפדפן; ה-cookie בשם XSRF-TOKEN חוזר בתוך header.
 */
export class ApiClient {
  private constructor(
    private readonly request: APIRequestContext,
    private readonly csrfToken: string,
  ) {}

  static async signIn(request: APIRequestContext, username: string): Promise<ApiClient> {
    await request.post(`${DISPATCHER_API}/auth/login`, { data: { username, password: MOCK_PASSWORD } });
    const { cookies } = await request.storageState();
    return new ApiClient(request, cookies.find((cookie) => cookie.name === 'XSRF-TOKEN')?.value ?? '');
  }

  /**
   * Creates an event the way a source would, and returns its id.
   * עברית: יוצר אירוע כפי שמקור (source) היה יוצר, ומחזיר את המזהה שלו.
   */
  async createIncomingEvent(): Promise<string> {
    const response = await this.request.post(`${MOCK_SERVER}/mock/events`, { data: {} });
    return (await response.json()).id;
  }

  async getEvent(eventId: string): Promise<{ status: string; version: number; acknowledged: boolean; assignee: { id: string } | null }> {
    const response = await this.request.get(`${DISPATCHER_API}/events/${eventId}`);
    return response.json();
  }

  async assign(eventId: string, technicianId: string): Promise<void> {
    const { version } = await this.getEvent(eventId);
    await this.request.post(`${DISPATCHER_API}/events/${eventId}/assign`, {
      headers: { 'X-XSRF-TOKEN': this.csrfToken },
      data: { technicianId, expectedVersion: version },
    });
  }
}
