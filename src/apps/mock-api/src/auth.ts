import type { NextFunction, Request, Response } from 'express';
import { randomBytes } from 'node:crypto';
import type { LoginRequest, User, UserRole } from '@field-service/shared/api-models';
import { forbidden, ProblemError } from './problem';
import { MOCK_PASSWORD } from './seed';
import { state, type MockUser } from './state';

const SESSION_COOKIE = 'fs.session';
const CSRF_COOKIE = 'XSRF-TOKEN';
const CSRF_HEADER = 'x-xsrf-token';
const SESSION_VALUE_PREFIX = 'mock-session.';
const SESSION_MS = 12 * 3_600_000;

/**
 * Each client calls the server under its own prefix; a call without a prefix (a tool, a test) also works.
 * עברית: כל לקוח קורא לשרת תחת הקידומת שלו; גם קריאה בלי קידומת (כלי, בדיקה) עובדת.
 */
export const CLIENT_PREFIXES = ['', '/dispatcher', '/technician'];

const ROLE_OF_PREFIX: Record<string, UserRole | undefined> = {
  '/dispatcher': 'dispatcher',
  '/technician': 'technician',
};

/**
 * The prefix this request came under: "/dispatcher/api" gives "/dispatcher".
 * עברית: הקידומת שתחתיה הגיעה הבקשה: מ-"/dispatcher/api" מתקבל "/dispatcher".
 */
const prefixOf = (req: Request) => req.baseUrl.replace(/\/api$/, '');

function readCookies(header: string | undefined): Record<string, string> {
  const pairs = (header ?? '')
    .split(';')
    .map((part) => part.trim().split('='))
    .filter(([name]) => name)
    .map(([name, ...value]) => [name, decodeURIComponent(value.join('='))]);
  return Object.fromEntries(pairs);
}

/**
 * The mock session cookie is just the user id with a prefix. The real server's cookie is encrypted and signed.
 * עברית: ה-cookie של הסשן בשרת הדמה הוא פשוט מזהה המשתמש עם קידומת. בשרת האמיתי ה-cookie מוצפן וחתום.
 */
export function userFromCookies(header: string | undefined): MockUser | null {
  const session = readCookies(header)[SESSION_COOKIE];
  if (!session?.startsWith(SESSION_VALUE_PREFIX)) return null;
  const userId = session.slice(SESSION_VALUE_PREFIX.length);
  return state.users.find((u) => u.id === userId) ?? null;
}

/**
 * Signs in: sets the session cookie (not readable by scripts) and the XSRF-TOKEN cookie (readable),
 * both limited to the client's prefix, and returns the user.
 * A client signs in only users of its own role.
 *
 * עברית: כניסה למערכת: קובע את ה-cookie של הסשן (לא קריא לסקריפטים) ואת ה-cookie בשם XSRF-TOKEN (קריא),
 * שניהם מוגבלים לקידומת של הלקוח, ומחזיר את המשתמש. לקוח מכניס רק משתמשים בתפקיד שלו.
 */
export function login(req: Request, res: Response): User {
  const { username, password }: LoginRequest = req.body;
  const user = state.users.find((u) => u.username === username?.trim().toLowerCase());
  if (!user || password !== MOCK_PASSWORD) {
    throw new ProblemError(401, 'invalid_credentials', 'Wrong user name or password');
  }

  const prefix = prefixOf(req);
  const clientRole = ROLE_OF_PREFIX[prefix];
  if (clientRole && user.role !== clientRole) throw forbidden('This app is for users of the other role');

  const cookie = {
    path: prefix || '/',
    sameSite: 'strict' as const,
    maxAge: SESSION_MS,
  };
  res.cookie(SESSION_COOKIE, SESSION_VALUE_PREFIX + user.id, {
    ...cookie,
    httpOnly: true,
  });
  res.cookie(CSRF_COOKIE, randomBytes(16).toString('hex'), cookie);

  return { id: user.id, name: user.name, role: user.role };
}

export function logout(req: Request, res: Response): void {
  const path = prefixOf(req) || '/';
  res.clearCookie(SESSION_COOKIE, { path });
  res.clearCookie(CSRF_COOKIE, { path });
}

/**
 * Express keeps the signed-in user here for the route handlers.
 * עברית: כאן Express שומר את המשתמש המחובר עבור ה-handlers של הנתיבים.
 */
export interface AuthenticatedRequest extends Request {
  user: MockUser;
}

/**
 * Lets in a request with a session. A request that changes something must also repeat the
 * XSRF-TOKEN cookie in a header, which another site cannot do.
 * עברית: מכניס בקשה שיש לה סשן. בקשה שמשנה משהו חייבת גם לחזור על ה-cookie בשם XSRF-TOKEN בתוך header,
 * דבר שאתר אחר לא יכול לעשות.
 */
export function requireUser(req: Request, _res: Response, next: NextFunction): void {
  const user = userFromCookies(req.headers.cookie);
  if (!user) {
    next(new ProblemError(401, 'invalid_credentials', 'Sign in again'));
    return;
  }

  const changesSomething = !['GET', 'HEAD'].includes(req.method);
  const csrfCookie = readCookies(req.headers.cookie)[CSRF_COOKIE];
  if (changesSomething && (!csrfCookie || req.header(CSRF_HEADER) !== csrfCookie)) {
    next(forbidden('Missing or wrong X-XSRF-TOKEN header'));
    return;
  }

  (req as AuthenticatedRequest).user = user;
  next();
}
