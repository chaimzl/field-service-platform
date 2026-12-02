import { HttpErrorResponse } from '@angular/common/http';
import type { Problem, ProblemCode } from '@field-service/shared/api-models';

/**
 * Text shown to the user for each rejection reason the server can return.
 * עברית: הטקסט שמוצג למשתמש עבור כל סיבת דחייה שהשרת יכול להחזיר.
 */
const MESSAGES: Record<ProblemCode, string> = {
  invalid_credentials: 'שם המשתמש או הסיסמה שגויים',
  forbidden: 'אין לך הרשאה לבצע את הפעולה הזו',
  not_found: 'הפריט לא נמצא. ייתכן שהוא כבר לא זמין לך',
  validation_failed: 'הנתונים שנשלחו אינם תקינים',
  invalid_transition: 'המעבר הזה לא אפשרי במצב הנוכחי של האירוע',
  version_conflict: 'האירוע השתנה בזמן שעבדת עליו. הנתונים עודכנו, אפשר לנסות שוב',
  assignment_changed: 'האירוע הוקצה מחדש אחרי שביצעת את הפעולה, ולכן היא לא נשמרה',
  already_assigned: 'האירוע כבר הוקצה',
  already_requested: 'כבר נשלחה בקשה לאירוע הזה',
  request_already_decided: 'הבקשה כבר טופלה',
  event_closed: 'האירוע סגור',
};

const OFFLINE_MESSAGE = 'אין חיבור לשרת. נסו שוב בעוד רגע';
const UNKNOWN_MESSAGE = 'הפעולה נכשלה. נסו שוב';

/**
 * The server's problem details from a failed HTTP call, or null when the call never reached the server.
 * עברית: פרטי הבעיה (problem) מהשרת עבור קריאת HTTP שנכשלה, או null כשהקריאה כלל לא הגיעה לשרת.
 */
export function problemOf(error: unknown): Problem | null {
  const body = error instanceof HttpErrorResponse ? error.error : null;
  return body && typeof body === 'object' && 'code' in body ? (body as Problem) : null;
}

/**
 * A message that can be shown to the user for any failed HTTP call.
 * עברית: הודעה שאפשר להציג למשתמש עבור כל קריאת HTTP שנכשלה.
 */
export function errorMessage(error: unknown): string {
  const problem = problemOf(error);
  if (problem) return MESSAGES[problem.code] ?? UNKNOWN_MESSAGE;

  const neverReachedServer = error instanceof HttpErrorResponse && error.status === 0;
  return neverReachedServer ? OFFLINE_MESSAGE : UNKNOWN_MESSAGE;
}
