import type { NotificationKind } from '@field-service/shared/api-models';
import type { IconName } from '@field-service/shared/ui-design-system';

interface KindDisplay {
  /**
   * Short heading of a live toast.
   * עברית: כותרת קצרה של הודעה קופצת (live toast).
   */
  label: string;
  icon: IconName;
  /**
   * Tailwind classes of the round icon badge.
   * עברית: מחלקות Tailwind של תג האייקון העגול.
   */
  badgeClasses: string;
}

/**
 * How each kind of notification looks.
 * עברית: איך נראה כל סוג התראה.
 */
export const NOTIFICATION_KINDS: Record<NotificationKind, KindDisplay> = {
  eventCreated: { label: 'אירוע חדש', icon: 'zap', badgeClasses: 'bg-crit-soft text-crit' },
  eventAssigned: { label: 'הוקצה לך', icon: 'flag', badgeClasses: 'bg-teal-soft text-teal' },
  eventTransferredToYou: { label: 'הועבר אליך', icon: 'swap', badgeClasses: 'bg-teal-soft text-teal' },
  eventTransferredAway: { label: 'אירוע הועבר', icon: 'swap', badgeClasses: 'bg-surface-2 text-ink-2' },
  statusChanged: { label: 'עדכון סטטוס', icon: 'history', badgeClasses: 'bg-ok-soft text-ok' },
  messageReceived: { label: 'הודעה חדשה', icon: 'msg', badgeClasses: 'bg-accent-soft text-accent' },
  assignmentRequested: { label: 'בקשה מטכנאי', icon: 'flag', badgeClasses: 'bg-violet-soft text-violet' },
  assignmentRequestApproved: { label: 'בקשה אושרה', icon: 'check', badgeClasses: 'bg-ok-soft text-ok' },
  assignmentRequestRejected: { label: 'בקשה לא אושרה', icon: 'x', badgeClasses: 'bg-surface-2 text-ink-2' },
};
