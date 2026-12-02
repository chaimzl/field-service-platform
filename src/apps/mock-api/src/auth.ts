import type { NextFunction, Request, Response } from 'express';
import type { LoginRequest, LoginResponse } from '@field-service/shared/api-models';
import { ProblemError } from './problem';
import { MOCK_PASSWORD } from './seed';
import { state, type MockUser } from './state';

const TOKEN_PREFIX = 'mock-token.';
const SESSION_HOURS = 12;

/**
 * The mock token is just the user id with a prefix. The real server issues a signed JWT.
 * עברית: ה-token של שרת הדמה הוא פשוט מזהה המשתמש עם קידומת. השרת האמיתי מנפיק JWT חתום.
 */
export function userFromToken(token: string | null | undefined): MockUser | null {
  if (!token?.startsWith(TOKEN_PREFIX)) return null;
  const userId = token.slice(TOKEN_PREFIX.length);
  return state.users.find((u) => u.id === userId) ?? null;
}

export function login({ username, password }: LoginRequest): LoginResponse {
  const user = state.users.find((u) => u.username === username?.trim().toLowerCase());
  if (!user || password !== MOCK_PASSWORD) {
    throw new ProblemError(401, 'invalid_credentials', 'Wrong user name or password');
  }

  return {
    accessToken: TOKEN_PREFIX + user.id,
    expiresAt: new Date(Date.now() + SESSION_HOURS * 3_600_000).toISOString(),
    user: { id: user.id, name: user.name, role: user.role },
  };
}

/**
 * Express keeps the signed-in user here for the route handlers.
 * עברית: כאן Express שומר את המשתמש המחובר עבור ה-handlers של הנתיבים.
 */
export interface AuthenticatedRequest extends Request {
  user: MockUser;
}

export function requireUser(req: Request, _res: Response, next: NextFunction): void {
  const header = req.header('authorization') ?? '';
  const user = userFromToken(header.replace(/^Bearer /i, ''));
  if (!user) {
    next(new ProblemError(401, 'invalid_credentials', 'Sign in again'));
    return;
  }
  (req as AuthenticatedRequest).user = user;
  next();
}
