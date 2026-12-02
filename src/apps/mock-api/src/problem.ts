import type { NextFunction, Request, Response } from 'express';
import type { ProblemCode } from '@field-service/shared/api-models';

/**
 * A rejected request. Thrown anywhere in the mock and turned into an RFC 7807 response.
 * עברית: בקשה שנדחתה (problem). נזרקת מכל מקום בשרת הדמה והופכת לתשובת RFC 7807.
 */
export class ProblemError extends Error {
  constructor(
    readonly status: number,
    readonly code: ProblemCode,
    message: string,
    readonly extra: Record<string, unknown> = {},
  ) {
    super(message);
  }
}

export const notFound = (what: string) => new ProblemError(404, 'not_found', `${what} was not found`);
export const forbidden = (message: string) => new ProblemError(403, 'forbidden', message);

export function problemHandler(error: unknown, _req: Request, res: Response, _next: NextFunction): void {
  if (error instanceof ProblemError) {
    res
      .status(error.status)
      .type('application/problem+json')
      .send({ title: error.message, status: error.status, code: error.code, ...error.extra });
    return;
  }

  console.error(error);
  res.status(500).type('application/problem+json').send({ title: 'Unexpected error', status: 500, code: 'validation_failed' });
}
