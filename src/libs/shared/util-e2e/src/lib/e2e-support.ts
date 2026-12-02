import { expect, type APIRequestContext, type Page } from '@playwright/test';

/**
 * Helpers shared by the end-to-end tests of both apps.
 * The tests run against the mock server (apps/mock-api), which keeps its state in memory,
 * so every test creates the event it needs instead of relying on the seed data.
 *
 * עברית: עזרים משותפים לבדיקות הקצה-לקצה של שתי האפליקציות.
 * הבדיקות רצות מול שרת הדמה (apps/mock-api), ששומר את המצב שלו בזיכרון,
 * ולכן כל בדיקה יוצרת את האירוע שהיא צריכה במקום להסתמך על נתוני ה-seed.
 */
const MOCK_SERVER = 'http://localhost:3000';

/**
 * The password of every seeded user in the mock server (see apps/mock-api/src/seed.ts).
 * עברית: הסיסמה של כל משתמש seed בשרת הדמה (ראו apps/mock-api/src/seed.ts).
 */
const MOCK_PASSWORD = process.env['E2E_PASSWORD'] ?? '1234';

export async function signIn(page: Page, username: string): Promise<void> {
  await page.goto('/login');
  await page.getByLabel('שם משתמש').fill(username);
  await page.getByLabel('סיסמה').fill(MOCK_PASSWORD);
  await page.getByRole('button', { name: 'כניסה' }).click();
  await expect(page).not.toHaveURL(/login/);
}

/**
 * Calls the mock server's REST API as a given user, for setting up and checking state behind the UI.
 * עברית: קורא ל-REST API של שרת הדמה בתור משתמש מסוים, כדי להכין ולבדוק מצב מאחורי הממשק.
 */
export class ApiClient {
  private constructor(
    private readonly request: APIRequestContext,
    private readonly token: string,
  ) {}

  static async signIn(request: APIRequestContext, username: string): Promise<ApiClient> {
    const response = await request.post(`${MOCK_SERVER}/api/auth/login`, { data: { username, password: MOCK_PASSWORD } });
    const { accessToken } = await response.json();
    return new ApiClient(request, accessToken);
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
    const response = await this.request.get(`${MOCK_SERVER}/api/events/${eventId}`, { headers: this.headers });
    return response.json();
  }

  async assign(eventId: string, technicianId: string): Promise<void> {
    const { version } = await this.getEvent(eventId);
    await this.request.post(`${MOCK_SERVER}/api/events/${eventId}/assign`, {
      headers: this.headers,
      data: { technicianId, expectedVersion: version },
    });
  }

  private get headers() {
    return { Authorization: `Bearer ${this.token}` };
  }
}
