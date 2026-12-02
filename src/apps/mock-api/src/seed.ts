import type {
  AssignmentRequest,
  EventField,
  EventLocation,
  EventStatus,
  FieldEventSource,
  Message,
  StatusChange,
  UserNotification,
  UserRole,
} from '@field-service/shared/api-models';
import type { MockState, MockUser, StoredEvent } from './state';

/**
 * Every seeded user signs in with this password. It exists only in the mock.
 * עברית: כל משתמש ב-seed נכנס עם הסיסמה הזו. היא קיימת רק בשרת הדמה.
 */
export const MOCK_PASSWORD = '1234';

const user = (id: string, username: string, name: string, role: UserRole, pushDeviceName: string | null = null): MockUser => ({
  id,
  username,
  name,
  role,
  pushDeviceName,
});

export const USERS: MockUser[] = [
  user('shira', 'shira.levi', 'שירה לוי', 'dispatcher'),
  user('alon', 'alon.m', 'אלון מזרחי', 'dispatcher'),
  user('tamar', 'tamar.g', 'תמר גולן', 'dispatcher'),
  user('yossi', 'yossi.a', 'יוסי אברהם', 'technician', 'אנדרואיד'),
  user('avi', 'avi.l', 'אבי לוי', 'technician', 'אנדרואיד'),
  user('muhammad', 'muhammad.h', 'מוחמד חאג׳', 'technician', 'אייפון · מסך הבית'),
  user('ronit', 'ronit.p', 'רונית פרץ', 'technician', '2 מכשירים'),
  user('samer', 'samer.k', 'סאמר חורי', 'technician', 'אנדרואיד'),
  user('dana', 'dana.c', 'דנה כהן', 'technician', 'אנדרואיד'),
  user('igor', 'igor.s', 'איגור שפירא', 'technician'),
  user('michal', 'michal.b', 'מיכל ברק', 'technician', 'אנדרואיד'),
];

export const SOURCES = {
  pressure: { id: 'pressure-sensors-acme', name: 'חיישני לחץ ACME', agentName: 'מוקד-צפון', prefix: 'ACME-ALM' },
  callCenter: { id: 'call-center-106', name: 'מוקד 106', agentName: 'מוקד-צפון', prefix: '106' },
  scada: { id: 'scada-pumps', name: 'SCADA תחנות שאיבה', agentName: 'תחנות-שאיבה', prefix: 'PS' },
  meters: { id: 'meter-reading', name: 'קריאת מונים מרחוק', agentName: 'מוקד-צפון', prefix: 'WM' },
  manual: { id: 'field-reports', name: 'דיווח ידני', agentName: 'מוקד-צפון', prefix: 'MAN' },
} as const;

export type SourceKey = keyof typeof SOURCES;

/**
 * An event as a source would report it. The simulator turns templates into new events.
 * עברית: אירוע כפי שמקור (source) היה מדווח עליו. הסימולטור הופך תבניות לאירועים חדשים.
 */
export interface EventTemplate {
  source: SourceKey;
  title: string;
  description: string;
  location: EventLocation;
  fields: EventField[];
}

const at = (address: string, latitude: number, longitude: number): EventLocation => ({ address, latitude, longitude });
const field = (label: string, value: string, abnormal = false): EventField => ({ label, value, abnormal });

export const EVENT_TEMPLATES: EventTemplate[] = [
  {
    source: 'pressure',
    title: 'ירידת לחץ חדה בקו ראשי',
    description: 'חיישן PS-114 מדווח על ירידה של 1.6 bar בתוך 5 דקות. ייתכן פיצוץ בקו הראשי.',
    location: at('רח׳ הכרמל 22', 32.17845, 34.90721),
    fields: [field('חיישן', 'PS-114'), field('לחץ נמדד', '1.4 bar', true), field('סף התראה', '3.0 bar'), field('שינוי ב-5 דק׳', '−1.6 bar', true)],
  },
  {
    source: 'pressure',
    title: 'לחץ נמוך בקו משני',
    description: 'לחץ מתחת לסף בשלושה חיישנים סמוכים.',
    location: at('רח׳ הרב קוק 9', 32.183, 34.91185),
    fields: [field('חיישן', 'PS-131'), field('לחץ נמדד', '2.2 bar', true), field('סף התראה', '3.0 bar')],
  },
  {
    source: 'callCenter',
    title: 'אין מים בבניין מגורים',
    description: 'דיירים בקומות העליונות מדווחים שאין מים מהבוקר.',
    location: at('רח׳ שקד 17', 32.18182, 34.90678),
    fields: [field('מדווח', 'ועד הבית · 052-•••-8813')],
  },
  {
    source: 'callCenter',
    title: 'מים עכורים מהברז',
    description: 'תושב מדווח על מים בצבע חום מהברז במטבח.',
    location: at('רח׳ האגוז 4', 32.18228, 34.90657),
    fields: [field('מדווח', 'תושב · 054-•••-1290')],
  },
  {
    source: 'scada',
    title: 'טמפרטורה גבוהה במנוע משאבה 1',
    description: 'טמפרטורת המנוע עלתה ל-92°C.',
    location: at('תחנה 2, שד׳ ששת הימים', 32.1748, 34.90043),
    fields: [field('תג SCADA', 'PS2.P1.TEMP'), field('טמפרטורה', '92°C', true), field('סף', '85°C')],
  },
  {
    source: 'meters',
    title: 'צריכה חריגה בלילה',
    description: 'צריכה רציפה של 40 ליטר לשעה בין 01:00 ל-05:00. ייתכן שיש נזילה בנכס.',
    location: at('רח׳ נחשון 11', 32.17474, 34.90668),
    fields: [field('מונה', 'WM-55-02210'), field('צריכה לילית', '40 ל׳/ש׳', true)],
  },
];

/**
 * Builds the starting state: the same events, requests and notifications the design shows.
 * עברית: בונה את מצב הפתיחה: אותם אירועים, בקשות והתראות שמופיעים בעיצוב.
 */
export function createSeedState(): MockState {
  const now = Date.now();
  const minutesAgo = (minutes: number) => new Date(now - minutes * 60_000).toISOString();
  const ref = (id: string) => {
    const found = USERS.find((u) => u.id === id);
    if (!found) throw new Error(`Unknown seed user ${id}`);
    return { id: found.id, name: found.name };
  };
  const source = (key: SourceKey, externalId: string): FieldEventSource => ({
    id: SOURCES[key].id,
    name: SOURCES[key].name,
    agentName: SOURCES[key].agentName,
    externalId,
  });

  let historySeq = 0;
  const change = (
    minutes: number,
    from: EventStatus | null,
    to: EventStatus,
    actorId: string | null,
    assigneeId: string | null = null,
  ): StatusChange => ({
    id: `h${++historySeq}`,
    at: minutesAgo(minutes),
    from,
    to,
    actor: actorId ? ref(actorId) : null,
    assignee: assigneeId ? ref(assigneeId) : null,
    previousAssignee: null,
    note: null,
  });

  let messageSeq = 0;
  const message = (eventId: string, senderId: string, minutes: number, text: string): Message => {
    const sender = USERS.find((u) => u.id === senderId);
    if (!sender) throw new Error(`Unknown seed user ${senderId}`);
    return { id: `m${++messageSeq}`, eventId, sender: ref(senderId), senderRole: sender.role, text, sentAt: minutesAgo(minutes) };
  };

  const event = (partial: Partial<StoredEvent> & Pick<StoredEvent, 'id' | 'title' | 'location' | 'source' | 'createdAt'>): StoredEvent => ({
    description: '',
    status: 'new',
    priority: false,
    fields: [],
    assignee: null,
    version: 1,
    // Every move to "assigned" in the history is one assign or one transfer.
    // עברית: כל מעבר ל"מוקצה" בהיסטוריה הוא הקצאה אחת או העברה אחת.
    assignmentNumber: (partial.history ?? []).filter((change) => change.to === 'assigned').length,
    assignedAt: null,
    closedAt: null,
    acknowledged: true,
    unreadMessages: 0,
    history: [],
    messages: [],
    unreadBy: {},
    ...partial,
  });

  const events: StoredEvent[] = [
    event({
      id: 'EV-1872',
      title: 'נזילה במדרכה מול בניין מגורים',
      description:
        'תושבת מדווחת על מים שנובעים מהמדרכה מול הכניסה לבניין, כשלושה מטרים מהמרזב. זרימה קבועה מהבוקר, השלולית מגיעה לכביש. לדבריה המים צלולים ואין ריח, והלחץ בברזים בדירה תקין. שכנים מהבניין הסמוך אמרו שראו את הנזילה כבר אתמול בערב, אז היא הייתה קטנה יותר.',
      location: at('רח׳ ויצמן 96', 32.17456, 34.91228),
      source: source('callCenter', '106-884213'),
      fields: [field('מדווחת', 'תושבת · 054-•••-4417'), field('מספר קריאה', '106-884213')],
      createdAt: minutesAgo(6.3),
      history: [change(6.3, null, 'new', null)],
    }),
    event({
      id: 'EV-1858',
      title: 'מכסה שוחה רופף',
      description: 'מכסה שוחה זז כשרכב עובר מעליו, נשמע רעש חבטה. דווח ע״י פקח עירוני.',
      location: at('רח׳ הבנים 12', 32.17334, 34.91228),
      source: source('manual', 'MAN-55120'),
      fields: [field('מדווח', 'פקח עירוני')],
      createdAt: minutesAgo(151),
      history: [change(151, null, 'new', null)],
    }),
    event({
      id: 'EV-1869',
      title: 'תקלת משאבה בתחנת שאיבה 3',
      description:
        'משאבה 2 דיווחה על תקלה וירידת זרם לאפס. לחץ היציאה מהתחנה ירד. משאבה 1 ממשיכה לעבוד לבד ומחזיקה את הלחץ ברשת, אבל בלי גיבוי. התקלה חזרה פעמיים בשבוע האחרון, ובפעם הקודמת אופסה מרחוק.',
      location: at('תחנה 3, רח׳ קרן היסוד', 32.17681, 34.91713),
      source: source('scada', 'PS3-20261201-0047'),
      fields: [field('תג SCADA', 'PS3.P2.FAULT'), field('זרם מנוע', '0 A', true), field('לחץ יציאה', '0.0 bar', true)],
      createdAt: minutesAgo(72),
      status: 'inProgress',
      priority: true,
      assignee: ref('yossi'),
      assignedAt: minutesAgo(67.5),
      version: 4,
      history: [change(72, null, 'new', null), change(67.5, 'new', 'assigned', 'shira', 'yossi'), change(35, 'assigned', 'inProgress', 'yossi')],
      messages: [
        message('EV-1869', 'yossi', 35, 'הגעתי לתחנה. משאבה 2 לא מתניעה, יש ריח שרוף מהמנוע.'),
        message('EV-1869', 'shira', 33, 'שולחת את הטלפון של הספק בהודעה הבאה. צריך גיבוי?'),
        message('EV-1869', 'yossi', 14, 'הפעלתי את משאבת הגיבוי. מחכה 20 דקות לבדיקת לחץ לפני סגירה.'),
      ],
      unreadBy: { shira: 1, alon: 1, tamar: 1 },
    }),
    event({
      id: 'EV-1864',
      title: 'ריח ביוב בחצר בית ספר',
      description: 'מנהלת בית הספר מדווחת על ריח חזק ליד שוחת הביוב בחצר האחורית.',
      location: at('רח׳ תל חי 9', 32.18277, 34.9168),
      source: source('callCenter', '106-883990'),
      fields: [field('מדווחת', 'מנהלת בית הספר · 03-•••-2210')],
      createdAt: minutesAgo(130),
      status: 'waitingForInfo',
      assignee: ref('muhammad'),
      assignedAt: minutesAgo(116),
      version: 5,
      history: [
        change(130, null, 'new', null),
        change(116, 'new', 'assigned', 'shira', 'muhammad'),
        change(90, 'assigned', 'inProgress', 'muhammad'),
        { ...change(66, 'inProgress', 'waitingForInfo', 'muhammad'), note: 'השער נעול' },
      ],
      messages: [message('EV-1864', 'muhammad', 64, 'השער נעול. מחכה לאב-בית.')],
    }),
    event({
      id: 'EV-1866',
      title: 'מונה מים לא משדר 48 שעות',
      description: 'המונה לא שלח קריאה ב-48 השעות האחרונות.',
      location: at('רח׳ התבור 5', 32.17786, 34.90753),
      source: source('meters', 'WM-55-01922'),
      fields: [field('מונה', 'WM-55-01922'), field('קריאה אחרונה', '29.11 · 18:40')],
      createdAt: minutesAgo(150),
      status: 'assigned',
      assignee: ref('dana'),
      assignedAt: minutesAgo(108),
      acknowledged: false,
      version: 2,
      history: [change(150, null, 'new', null), change(108, 'new', 'assigned', 'shira', 'dana')],
    }),
    event({
      id: 'EV-1861',
      title: 'בקשה לבדיקת איכות מים',
      description: 'תושב מבקש בדיקת איכות מים אחרי עבודות תשתית ברחוב.',
      location: at('רח׳ גלבוע 3', 32.17271, 34.91131),
      source: source('callCenter', '106-883811'),
      fields: [field('מדווח', 'תושב · 050-•••-3318')],
      createdAt: minutesAgo(160),
      status: 'assigned',
      assignee: ref('ronit'),
      assignedAt: minutesAgo(125),
      version: 2,
      history: [change(160, null, 'new', null), change(125, 'new', 'assigned', 'shira', 'ronit')],
    }),
    event({
      id: 'EV-1851',
      title: 'החלפת מגוף ראשי',
      description: 'מגוף 6״ לא נסגר עד הסוף. נדרשת החלפה.',
      location: at('רח׳ גולומב 18', 32.17877, 34.9014),
      source: source('manual', 'MAN-55003'),
      createdAt: minutesAgo(260),
      status: 'waitingForInfo',
      assignee: ref('dana'),
      assignedAt: minutesAgo(240),
      version: 5,
      history: [
        change(260, null, 'new', null),
        change(240, 'new', 'assigned', 'shira', 'dana'),
        change(220, 'assigned', 'inProgress', 'dana'),
        change(180, 'inProgress', 'waitingForInfo', 'dana'),
      ],
    }),
    event({
      id: 'EV-1857',
      title: 'דליפה ממד מים ראשי',
      location: at('רח׳ סירקין 2', 32.18201, 34.9014),
      source: source('callCenter', '106-883700'),
      createdAt: minutesAgo(240),
      status: 'done',
      assignee: ref('avi'),
      assignedAt: minutesAgo(230),
      closedAt: minutesAgo(146),
      version: 6,
      history: [
        change(240, null, 'new', null),
        change(230, 'new', 'assigned', 'shira', 'avi'),
        change(200, 'assigned', 'inProgress', 'avi'),
        change(146, 'inProgress', 'done', 'avi'),
      ],
    }),
    event({
      id: 'EV-1860',
      title: 'התרעת לחץ במגוף 14',
      location: at('רח׳ קלישר 9', 32.17845, 34.91303),
      source: source('pressure', 'ACME-ALM-55790'),
      createdAt: minutesAgo(180),
      status: 'cancelled',
      closedAt: minutesAgo(170),
      version: 2,
      history: [change(180, null, 'new', null), { ...change(170, 'new', 'cancelled', 'shira'), note: 'התרעת שווא' }],
    }),
  ];

  const requests: AssignmentRequest[] = [
    {
      id: 'r1',
      eventId: 'EV-1858',
      technician: ref('samer'),
      note: 'אני 300 מטר משם. יש לי מכסה חלופי ברכב.',
      status: 'pending',
      createdAt: minutesAgo(2),
      decidedAt: null,
      decidedBy: null,
    },
    { id: 'r2', eventId: 'EV-1872', technician: ref('avi'), note: null, status: 'pending', createdAt: minutesAgo(0.5), decidedAt: null, decidedBy: null },
    {
      id: 'r3',
      eventId: 'EV-1864',
      technician: ref('muhammad'),
      note: null,
      status: 'approved',
      createdAt: minutesAgo(118),
      decidedAt: minutesAgo(116),
      decidedBy: ref('shira'),
    },
  ];

  const notification = (
    id: string,
    userId: string,
    kind: UserNotification['kind'],
    eventId: string,
    title: string,
    body: string,
    minutes: number,
    read: boolean,
    channel: UserNotification['channel'] = 'live',
  ) => ({ userId, id, kind, eventId, title, body, createdAt: minutesAgo(minutes), read, channel });

  return {
    users: USERS,
    events,
    requests,
    notifications: [
      notification('n1', 'shira', 'assignmentRequested', 'EV-1872', 'בקשה מאבי לוי לקחת את EV-1872', 'נזילה במדרכה מול בניין מגורים', 0.5, false),
      notification('n2', 'shira', 'assignmentRequested', 'EV-1858', 'בקשה מסאמר חורי לקחת את EV-1858', 'אני 300 מטר משם. יש לי מכסה חלופי ברכב.', 2, false),
      notification('n3', 'shira', 'messageReceived', 'EV-1869', 'יוסי אברהם · EV-1869', 'הפעלתי את משאבת הגיבוי. מחכה 20 דקות לבדיקת לחץ לפני סגירה.', 14, false),
      notification('n4', 'shira', 'statusChanged', 'EV-1864', 'EV-1864 עבר ל"ממתין למידע"', 'מוחמד חאג׳', 66, true),
      notification('n5', 'dana', 'eventAssigned', 'EV-1866', 'הוקצה לך: מונה מים לא משדר 48 שעות', 'רח׳ התבור 5 · ע״י שירה לוי', 108, false, 'push'),
      notification('n6', 'yossi', 'eventAssigned', 'EV-1869', 'הוקצה לך: תקלת משאבה בתחנת שאיבה 3', 'תחנה 3, רח׳ קרן היסוד · ע״י שירה לוי', 67.5, true),
      notification('n7', 'yossi', 'messageReceived', 'EV-1869', 'שירה לוי · EV-1869', 'שולחת את הטלפון של הספק בהודעה הבאה. צריך גיבוי?', 33, true),
    ],
    pushSubscriptions: [],
    lastSeenAt: { dana: minutesAgo(46), igor: minutesAgo(15 * 60), michal: minutesAgo(16 * 60) },
    /**
     * Technicians shown as connected even without a real browser, so the dispatcher dashboard looks alive.
     * עברית: טכנאים שמוצגים כמחוברים גם בלי דפדפן אמיתי, כדי שלוח הטכנאים של הסדרן ייראה חי.
     */
    simulatedOnline: new Set(['yossi', 'avi', 'muhammad', 'ronit', 'samer']),
    handledIdempotencyKeys: new Map(),
    nextEventNumber: 1873,
    nextId: 100,
  };
}
