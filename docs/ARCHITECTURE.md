# מסמך ארכיטקטורה: Field Event Management System

מסמך זה מתאר את ההחלטות המרכזיות במערכת, את החלופות שנשקלו ונדחו ואת המחיר של כל בחירה.
הוראות הרצה נמצאות ב-[src/README.md](../src/README.md). מפת הקוד המלאה נמצאת ב-[HANDOVER.md](HANDOVER.md).

עודכן: 2026-12-02.

## תוכן

1. [היקף: מה מומש ומה מתוכנן](#1-היקף-מה-מומש-ומה-מתוכנן)
2. [תרשים ארכיטקטורה](#2-תרשים-ארכיטקטורה)
3. [הרכיבים וגבולות האחריות](#3-הרכיבים-וגבולות-האחריות)
4. [ה-Agent](#4-ה-agent)
5. [ה-Backend](#5-ה-backend)
6. [State Machine של אירוע](#6-state-machine-של-אירוע)
7. [מודל הנתונים](#7-מודל-הנתונים)
8. [זמן אמת והתראות](#8-זמן-אמת-והתראות)
9. [אבטחה ואימות](#9-אבטחה-ואימות)
10. [התנהגות כשרכיב אינו זמין](#10-התנהגות-כשרכיב-אינו-זמין)
11. [החלטות, חלופות ו-trade-offs](#11-החלטות-חלופות-ו-trade-offs)
12. [תרשים עתידי: מעבר ל-RabbitMQ](#12-תרשים-עתידי-מעבר-ל-rabbitmq)
13. [בונוס: עבודת הטכנאי במצב Offline](#13-בונוס-עבודת-הטכנאי-במצב-offline)
14. [מגבלות ידועות](#14-מגבלות-ידועות)
15. [שימוש בכלי AI](#15-שימוש-בכלי-ai)

---

## 1. היקף: מה מומש ומה מתוכנן

המטלה דורשת Flow אחד עובד מקצה לקצה ו-skeleton לשאר. בפועל מומש יותר מזה, ולכן חשוב להבחין בין שלוש רמות.

| רמה | מה כלול |
|---|---|
| **מומש ונבדק** | ה-Flow הנדרש: מקור -> Agent -> Backend -> מסד נתונים -> התראה לסדרן בזמן אמת. הוא נבדק גם בבדיקת מערכת אחת, עם דפדפן אמיתי מול ה-Agent וה-Backend האמיתיים. בנוסף: מכונת המצבים, הקצאה והעברה, הרשאות, נוכחות טכנאים, שיחה, בקשות של טכנאי לקחת אירוע, ועבודת הטכנאי בלי קליטה. |
| **מומש, לא אומת מקצה לקצה** | Web Push בדפדפן אמיתי (צד השרת נבדק עם שולח חלופי), התקנת ה-PWA, ותור ה-offline של הטכנאי מול ה-Backend האמיתי (נבדק מול שרת הדמה ובבדיקות יחידה). |
| **תכנון בלבד** | הגדרות ייצור (תעודה אמיתית, מאגר סודות), הרצת כמה מופעים של ה-Backend, מעבר ל-message broker ([סעיף 12](#12-תרשים-עתידי-מעבר-ל-rabbitmq)), ניהול משתמשים, מחיקת נתונים ישנים. |

כלל ההיקף שקבעתי לפרויקט: לבנות רק את מה שהמטלה דורשת, ובכל מקום שנדרשת בחירה לבחור את הקטנה ביותר. לכן עדיפות היא דגל יחיד (דלוק או כבוי), ואין SLA, מפה חיה של טכנאים, תמונות או חתימות.

---

## 2. תרשים ארכיטקטורה

```mermaid
flowchart LR
    subgraph Sources["External sources"]
        S1["Sensors"]
        S2["Call center"]
        S3["SCADA"]
    end

    subgraph AgentBox["Agent (.NET process)"]
        ING["Ingress API<br/>POST /ingress/v1/events"]
        FWD["OutboxForwarder<br/>background service"]
        ADB[("Agent DB<br/>OutboxMessages")]
        ING -->|"1. store"| ADB
        ADB -->|"2. read due"| FWD
    end

    subgraph BackendBox["Backend (.NET process)"]
        INGEST["Ingest endpoint<br/>POST /internal/ingest/events"]
        API["REST API<br/>/api/..."]
        HUB["SignalR hub<br/>/hubs/events"]
        APP["Application services"]
        DOM["Domain<br/>FieldEvent + state machine"]
        PUSHW["PushDeliveryWorker"]
        BDB[("Backend DB<br/>SQL Server")]
        INGEST --> APP
        API --> APP
        APP --> DOM
        APP --> BDB
        APP -->|"after commit"| HUB
        BDB --> PUSHW
    end

    subgraph Clients["Browsers"]
        DISP["Dispatcher console<br/>Angular, online only"]
        TECH["Technician PWA<br/>Angular, local-first<br/>IndexedDB + outbox"]
    end

    PS["Browser push services<br/>FCM / Mozilla / Apple"]

    S1 & S2 & S3 -->|"HTTPS + X-Api-Key"| ING
    FWD -->|"HTTPS + X-Agent-Key<br/>IncomingEventV1"| INGEST
    DISP <-->|"REST + cookie"| API
    TECH <-->|"REST + cookie"| API
    HUB -.->|"thin messages (ids)"| DISP
    HUB -.->|"thin messages (ids)"| TECH
    PUSHW -->|"Web Push (VAPID)"| PS
    PS -.->|"system notification"| DISP
    PS -.->|"system notification"| TECH
```

שני התהליכים בשרת אינם חולקים טבלאות. הדבר היחיד שעובר ביניהם הוא הודעה אחת, `IncomingEventV1`.

---

## 3. הרכיבים וגבולות האחריות

| רכיב | אחראי על | אינו אחראי על |
|---|---|---|
| **Agent** | זיהוי המקור, בדיקת הדיווח, שמירה עמידה, מסירה ל-Backend עד לאישור | יצירת אירוע, הקצאה, מחזור החיים של אירוע |
| **Backend** | הפיכת דיווח לאירוע (פעם אחת), מכונת המצבים, הרשאות, היסטוריה, התראות, נוכחות | קבלת דיווחים ישירות ממקורות |
| **Domain** (ספרייה) | כללי האירוע: מעברים, מי רשאי, גרסה | מסד נתונים, HTTP, SignalR |
| **קונסולת הסדרן** | הצגת כל האירועים והטכנאים, פקודות הסדרן | החלטה אם פקודה מותרת |
| **אפליקציית הטכנאי** | הצגת אירועי הטכנאי, פקודות גם בלי קליטה, סנכרון | החלטה אם פקודה מותרת |

**למה Agent ו-Backend הם שני תהליכים.** הסיבה שה-Agent קיים היא לקבל דיווחים גם כשה-Backend למטה. באותו תהליך, פריסה או נפילה של ה-Backend הייתה סוגרת גם את נקודת הכניסה של המקורות. בנוסף, לכל אחד משטח חשיפה אחר: ה-Agent חשוף למערכות חיצוניות, וה-Backend למשתמשים.

**למה לכל אחד מסד נתונים משלו.** מסד משותף הוא צימוד סמוי: ה-Agent היה צריך להכיר את הסכמה של ה-Backend, וכל שינוי בה היה שובר אותו. כך אפשר גם להציב Agent באתר אחר, קרוב למקורות, עם מסד קטן משלו.

**למה שתי אפליקציות Angular.** המטלה דורשת ממשק נפרד לכל סוג משתמש, ושני הממשקים שונים באופן יסודי: הקונסולה פועלת רק online, ואפליקציית הטכנאי היא local-first. הקוד המשותף (מודלים, לקוח API, רכיבי UI, כניסה, התראות) נמצא ב-`libs/shared`. כללי lint אוסרים על שתי האפליקציות לתלות זו בזו.

---

## 4. ה-Agent

קוד: `src/server/src/FieldService.Agent`.

### 4.1 מהלך של דיווח

```mermaid
sequenceDiagram
    participant S as Source
    participant A as Agent (Ingress)
    participant O as Agent DB (outbox)
    participant F as OutboxForwarder
    participant B as Backend
    participant D as Dispatcher

    S->>A: POST /ingress/v1/events (X-Api-Key)
    A->>A: identify source, validate
    A->>O: INSERT OutboxMessage (Pending)
    A-->>S: 202 Accepted + receiptId
    loop every 2s, until confirmed
        F->>O: read due messages (oldest first)
        F->>B: POST /internal/ingest/events (X-Agent-Key)
        B->>B: one transaction: event + history + notifications
        B-->>F: 200 { eventId, duplicate }
        F->>O: mark Delivered
    end
    B--)D: SignalR EventCreated { eventId }
    D->>B: GET /api/events/{id}
```

### 4.2 חשיפה לעולם החיצוני

HTTP בלבד, שתי נקודות קצה:

- `POST /ingress/v1/events`: מקור מדווח על אירוע.
- `GET /ingress/v1/receipts/{id}`: מקור שואל מה קרה לדיווח (`pending`, `delivered`, `blocked`).

HTTP נבחר כי הוא המכנה המשותף: מוקד טלפוני, מערכת SCADA וסקריפט של חיישן יודעים לשלוח POST. מקור שמדבר פרוטוקול אחר (MQTT, קבצים) יקבל adapter בתוך ה-Agent שמסתיים באותה הודעה פנימית. כרגע בנוי adapter אחד.

לבודקים הוספתי עמוד הדגמה, **סימולטור מקור** (`/simulator/`), שה-Agent מגיש רק כשהוא מופעל בהגדרה (`Simulator:Enabled`). זו אינה נקודת כניסה שלישית: העמוד קורא לאותה `POST /ingress/v1/events` עם מפתח של מקור, ולכן דיווח ממנו עובר בדיוק את המסלול של מקור אמיתי. בענן יש לו מקור משלו (`simulator`) עם מפתח נפרד, שאפשר לבטל בלי לגעת באחרים.

### 4.3 אימות מקורות

לכל מקור מפתח API משלו, שנשלח ב-`X-Api-Key`.

- המקור אינו מצהיר מי הוא. הזהות (`SourceId`, שם המקור) נגזרת מהמפתח, ולכן מקור אינו יכול להתחזות למקור אחר.
- ההשוואה נעשית בזמן קבוע (`CryptographicOperations.FixedTimeEquals`).
- מפתח לכל מקור מאפשר להחליף או לחסום מקור אחד בלי לגעת באחרים.

בפיתוח המפתחות נמצאים בקובץ ההגדרות. בייצור הם שייכים למאגר סודות, ובצד ה-Agent נשמר רק hash שלהם. חיזוק אפשרי: חתימת HMAC על גוף הבקשה עם חותמת זמן, או mTLS.

### 4.4 תקשורת בין ה-Agent ל-Backend

**הבחירה: HTTP עם transactional outbox בצד השולח וקליטה idempotent בצד המקבל.**

- ה-Agent שומר את הדיווח במסד שלו **לפני** שהוא עונה למקור. `202` פירושו "לקחתי אחריות למסור", לא "נוצר אירוע".
- `OutboxForwarder` מוסר מהישן לחדש, ובכישלון מנסה שוב בהשהיה גדלה (2, 4, 8 שניות, עד דקה). הוא אינו מוותר.
- המסירה היא at-least-once: ה-Agent עלול ליפול אחרי השליחה ולפני שרשם "נמסר", ואז ישלח שוב.
- לכן ה-Backend מזהה דיווח שכבר יש לו לפי `(SourceId, ExternalEventId)`, עם אינדקס ייחודי במסד, ומחזיר את האירוע הקיים.

התוצאה העסקית היא "בדיוק פעם אחת", בלי טרנזקציה מבוזרת.

**ההודעה** היא ה-record `IncomingEventV1` בפרויקט `FieldService.IngestContract`, ששני התהליכים מפנים אליו, כך שהם אינם יכולים לסטות זה מזה. שינוי שובר יהיה טיפוס חדש (`V2`) ונתיב חדש, לא עריכה.

**שלושה מצבים של הודעה ב-outbox:** `Pending` (ממתינה), `Delivered` (ה-Backend אישר), `Blocked` (ה-Backend ענה 400 או 422: הדיווח עצמו פסול, ושליחה חוזרת לא תעזור). `Blocked` מונע מהודעה פגומה להישלח לנצח.

**מפתח שגוי אינו דיווח פסול.** כשה-Backend עונה 401 או 403, הבעיה היא בהגדרות של ה-Agent ולא בדיווח. ההודעה נשארת `Pending`, הסבב נעצר (אין טעם לנסות את ההודעות הבאות עם אותו מפתח), ונרשמת שגיאה ביומן. אחרי תיקון המפתח הכול נמסר, ושום דיווח אינו מסומן `Blocked` בטעות.

**הערוץ מוצפן.** ה-Agent קורא ל-Backend רק בכתובת HTTPS, ומסרב לשלוח את המפתח שלו לכתובת אחרת. היוצא מן הכלל היחיד הוא רשת פרטית בין קונטיינרים באותו מחשב (`docker-compose.yml`), ושם צריך להתיר זאת במפורש בהגדרה (`Backend:AllowPlainHttp`).

### 4.5 חלופות שנשקלו למימוש ה-Agent

| חלופה | יתרונות | למה נדחתה |
|---|---|---|
| **נבחר: שירות ASP.NET Core עם outbox ב-SQL ומסירה ב-HTTP** | אין תשתית נוספת. עמיד לנפילה של כל צד. קל להריץ ולבדוק מקומית. | דורש לכתוב retry ו-idempotency בעצמי. מופע מסירה יחיד. |
| Message broker (RabbitMQ / Azure Service Bus) בין ה-Agent ל-Backend | retry, dead-letter וסקייל מובנים. ניתוק מלא בין הצדדים. כמה צרכנים. | רכיב תשתית נוסף להתקין, לאבטח ולנטר. הנפח במטלה קטן (הודעות קצרות), וה-outbox נותן את אותה הבטחת מסירה. זה הכיוון העתידי, ראו [סעיף 12](#12-תרשים-עתידי-מעבר-ל-rabbitmq). |
| gRPC בין ה-Agent ל-Backend | חוזה מוקלד, סטרימינג, יעיל | ההודעות קטנות ובודדות. החוזה כבר מוקלד, כי שני הצדדים ב-.NET וחולקים ספרייה. אינו פותר את בעיית הזמינות בעצמו. |
| Agent שכותב ישירות למסד של ה-Backend | הפשוט ביותר, בלי רשת בין השניים | צימוד לסכמה. ה-Agent אינו עובד כשהמסד של ה-Backend למטה. עוקף את כללי ה-Domain. |
| Agent שמושך מהמקורות (polling) | מתאים למקור שאינו יודע לדחוף | מעכב, ודורש להכיר כל מקור. אפשר להוסיף כ-adapter בלי לשנות את השאר. |
| פונקציות serverless | סקייל אוטומטי, בלי שרת לתחזק | קושר לספק ענן. קשה להריץ מקומית. עדיין נדרש אחסון עמיד בין הקליטה למסירה. |

### 4.6 מה קורה כשה-Backend אינו זמין

ה-Agent ממשיך לקבל דיווחים כרגיל, והם מצטברים ב-outbox. בדיקת ה-`/health` של ה-Agent תלויה רק במסד שלו, לא ב-Backend. כשה-Backend חוזר, הדיווחים נמסרים לפי סדר קבלתם. דיווח אינו אובד, כי הוא נכתב לדיסק לפני שהמקור קיבל אישור.

### 4.7 חיבור מקור חדש

- **מקור בפורמט הקיים:** שורה חדשה בהגדרות (`Agent:Sources`: מזהה, שם, מפתח). אין שינוי קוד.
- **מקור בפורמט אחר:** adapter חדש שממיר את ה-payload שלו ל-`IncomingEventV1`. כל מה שאחריו (שמירה, מסירה, retry) משותף.
- **נתונים ייחודיים למקור** עוברים ברשימת `Fields` גנרית (תווית, ערך, סימון חריגה, סימון "לסדרן בלבד"), כך שמקור חדש אינו דורש שינוי סכמה.

---

## 5. ה-Backend

קוד: `src/server/src/FieldService.Backend`, `FieldService.Domain`.

### 5.1 שכבות

| שכבה | מה יש בה | תלויה ב- |
|---|---|---|
| `Domain` (פרויקט נפרד) | `FieldEvent`, מכונת המצבים, `AssignmentRequest`, שגיאות עסקיות | כלום |
| `Api` | נתיבים, סשן ו-CSRF, המרת שגיאות ל-RFC 7807, הגשת אפליקציות הלקוח | Application |
| `Application` | תרחישי שימוש: פקודות, שאילתות, קליטת דיווח, idempotency, יצירת התראות | Domain, Persistence |
| `Persistence` | EF Core, migrations, נתוני הדגמה | Domain |
| `Realtime` | ה-hub, נוכחות, שליחת הודעות | |
| `Notifications` | ה-worker ששולח Web Push | Persistence |

### 5.2 שלושה כללים של השרת

1. **ה-Domain מחליט, ה-Backend נושא.** כל כלל עסקי הוא מתודה של `FieldEvent`. אין setter ציבורי, ולכן אי אפשר לעקוף כלל מנקודת קצה חדשה. הכללים נבדקים בבדיקות יחידה בלי מסד ובלי HTTP.
2. **יחידת עבודה אחת לפקודה.** השינוי באירוע, שורת ההיסטוריה וההתראות נשמרים בטרנזקציה אחת. לא ייתכן אירוע שהשתנה בלי ההתראה שלו.
3. **הודעות זמן אמת נשלחות אחרי ה-commit**, והן רמז בלבד. האמת נמצאת במסד. הודעה נושאת רק מזהה, והלקוח קורא את האירוע ברגע שהיא מגיעה. הודעה שיוצאת כשהטרנזקציה עדיין פתוחה הייתה מחזירה לו את המצב שלפני הפקודה, ושום דבר לא היה מתקן את המסך אחר כך. לכן פקודה שרצה בתוך טרנזקציה (פקודה עם `Idempotency-Key`) מוסרת את ההודעות שלה ל-`AfterCommit`, והן יוצאות רק אחרי ה-commit.

### 5.3 מקביליות

- **פקודת סדרן** נושאת `expectedVersion`. אם האירוע השתנה בינתיים, היא נדחית ב-`409 version_conflict`, והקונסולה טוענת את האירוע מחדש.
- **במסד**, עמודת `Version` היא concurrency token. היא סוגרת את החלון בין קריאה לשמירה כששתי בקשות מתחרות באותו רגע.
- **פקודת טכנאי** אינה נושאת גרסה, כי היא עשויה להגיע מתור שנצבר בלי קליטה, כמה ברצף. היא נבדקת לפי הסטטוס הנוכחי ולפי מי הטכנאי המוקצה, ונושאת `Idempotency-Key` כדי שחזרה עליה תבוצע פעם אחת.
- **מספר ההקצאה.** סטטוס וטכנאי מוקצה אינם מספיקים: אירוע שהועבר לטכנאי אחר וחזר נראה אותו דבר. לכן לאירוע יש מונה (`AssignmentNumber`) שעולה בכל הקצאה והעברה, ושינוי סטטוס של טכנאי נושא את המספר שהיה כשהפקודה נכתבה (`expectedAssignment`). פקודה שמתייחסת להקצאה קודמת נדחית ב-`409 assignment_changed`. המונה משתנה רק כשהאירוע עובר ידיים, ולכן כמה פקודות ברצף מהתור אינן מתנגשות זו בזו.

בחרתי נעילה אופטימית ולא נעילת שורות, כי התנגשויות נדירות, ונעילה מחזיקה משאבים ומסתכנת ב-deadlock.

---

## 6. State Machine של אירוע

קוד: `src/server/src/FieldService.Domain/EventStateMachine.cs`, `FieldEvent.cs`.

```mermaid
stateDiagram-v2
    [*] --> New: report received
    New --> Assigned: assign (dispatcher)
    New --> Cancelled: cancel (dispatcher)

    Assigned --> InProgress: start (assignee)
    Assigned --> Assigned: transfer (dispatcher)
    Assigned --> Cancelled: cancel (dispatcher)

    InProgress --> WaitingForInfo: wait (assignee)
    InProgress --> Done: finish (assignee or dispatcher)
    InProgress --> Assigned: transfer (dispatcher)
    InProgress --> Cancelled: cancel (dispatcher)

    WaitingForInfo --> InProgress: resume (assignee)
    WaitingForInfo --> Assigned: transfer (dispatcher)
    WaitingForInfo --> Cancelled: cancel (dispatcher)

    Done --> [*]
    Cancelled --> [*]
```

| מצב | משמעות | סוג |
|---|---|---|
| `New` | אירוע נכנס, טרם הוקצה | ראשוני |
| `Assigned` | הוקצה לטכנאי | פעיל |
| `InProgress` | הטכנאי מטפל | ביניים |
| `WaitingForInfo` | הטכנאי ממתין למידע | ביניים |
| `Done` | הטיפול הושלם | סופי |
| `Cancelled` | האירוע בוטל | סופי |

### איך המעברים מוגנים

- **רשימה לבנה.** המעברים מוגדרים בטבלה אחת: `(ממצב, למצב) -> מי רשאי`. מעבר שאינו בטבלה אינו קיים.
- **הקצאה והעברה הן פקודות נפרדות**, לא מעבר סטטוס כללי, כי הן משנות גם את הטכנאי המוקצה. כך אי אפשר להגיע ל-`Assigned` בלי טכנאי.
- **מקום אחד משנה סטטוס** (`MoveTo`), והוא תמיד יוצר שורת היסטוריה עם חותמת זמן מהשרת, המצב הקודם, המצב החדש והמשתמש המבצע. אין שינוי סטטוס בלי היסטוריה.
- **בדיקות.** בדיקה אחת עוברת על כל 36 הזוגות של מצבים ומוודאת שרק המעברים הרשומים מותרים. בדיקות נוספות מכסות כל פקודה (22 בדיקות Domain).

### שתי החלטות עסקיות

- **סגירה (`Done`) רק מ-`InProgress`:** אי אפשר להשלים עבודה שלא התחילה.
- **ביטול מכל מצב פעיל, לסדרן בלבד:** ביטול הוא החלטה ניהולית (דיווח שווא, כפילות), והוא אפשרי גם לפני הקצאה.

### למה טבלה ולא ספרייה

שישה מצבים ושמונה מעברים, בלי פעולות כניסה או יציאה ובלי מצבים מקוננים. טבלה של שמונה שורות קריאה יותר מ-DSL של ספרייה, ואפשר לבדוק אותה במלואה. ספרייה כמו Stateless תתאים כשיתווספו תנאים מורכבים או היררכיה.

הלקוח מחזיק עותק של הטבלה רק כדי להחליט אילו כפתורים להציג (ובאפליקציית הטכנאי, כדי לאפשר פעולה בלי קליטה). הסמכות היא השרת.

---

## 7. מודל הנתונים

### מסד ה-Backend

```mermaid
erDiagram
    Users ||--o{ Events : "assignee"
    Events ||--|{ StatusChanges : "history"
    Events ||--o{ Messages : "conversation"
    Events ||--o{ AssignmentRequests : "requested"
    Users ||--o{ AssignmentRequests : "technician"
    Users ||--o{ Notifications : "recipient"
    Users ||--o{ PushSubscriptions : "browser"
    Events ||--o{ UnreadCounters : "per user"
    Users ||--o{ HandledCommands : "idempotency"

    Users {
        int Id PK
        string UserName UK
        string Name
        string Role
        string PasswordHash
        datetime LastSeenAt
    }
    Events {
        int Id PK
        string Title
        string Description
        string Status
        bool Priority
        int Version "concurrency token"
        int AssignmentNumber "grows on assign and transfer"
        int AssigneeId FK
        bool Acknowledged
        string Location_Address
        float Location_Latitude
        float Location_Longitude
        string Source_SourceId "UK with ExternalId"
        string Source_ExternalId
        string Source_Name
        string Source_AgentName
        json Fields
        datetime CreatedAt
        datetime AssignedAt
        datetime ClosedAt
    }
    StatusChanges {
        int Id PK
        int EventId FK
        datetime At
        string From
        string To
        int ActorId
        int AssigneeId
        int PreviousAssigneeId
        string Note
    }
    Messages {
        int Id PK
        int EventId FK
        int SenderId
        string SenderRole
        string Text
        datetime SentAt
    }
    AssignmentRequests {
        int Id PK
        int EventId FK
        int TechnicianId FK
        string Status
        string Note
        datetime CreatedAt
        datetime DecidedAt
        int DecidedById
    }
    Notifications {
        int Id PK
        int UserId FK
        string Kind
        int EventId
        string Title
        string Body
        datetime CreatedAt
        datetime ReadAt
        datetime ReceivedAt
        datetime PushDueAt
        datetime PushSentAt
        int PushAttempts
    }
    PushSubscriptions {
        int Id PK
        int UserId FK
        string Endpoint UK
        string P256dh
        string Auth
        string DeviceName
    }
    UnreadCounters {
        int EventId PK
        int UserId PK
        int Count
    }
    HandledCommands {
        int UserId PK
        string Key PK
        string ResponseJson
        datetime HandledAt
    }
```

### מסד ה-Agent

טבלה אחת, `OutboxMessages`: `Id` (משמש גם כמזהה הקבלה למקור וגם כ-`MessageId` ל-Backend), `SourceId`, `ExternalEventId` (אינדקס ייחודי על השניים), `Payload` (ההודעה כ-JSON), `PayloadHash`, `Status`, `Attempts`, `NextAttemptAt`, `DeliveredAt`, `EventId`, `LastError`.

### החלטות במודל

- **`Fields` כעמודת JSON.** אלה נתונים חופשיים שהמקור שולח. הם שונים ממקור למקור, נקראים תמיד יחד עם האירוע ואינם משתתפים בשאילתות. טבלה נפרדת הייתה מוסיפה join בלי תועלת.
- **`Notifications` היא גם תור העבודה של ה-Push** (transactional outbox). ההתראה נכתבת בטרנזקציה של השינוי שגרם לה, ולכן אינה יכולה ללכת לאיבוד או להיווצר סתם.
- **`Version` הוא concurrency token.** ה-UPDATE כולל את הגרסה הקודמת בתנאי, והמסד מסרב לעדכון שהתבסס על שורה ישנה.
- **אינדקס ייחודי על `(Source_SourceId, Source_ExternalId)`** הוא ההבטחה שדיווח הופך לאירוע אחד.
- **enums נשמרים כמחרוזות**, כדי שיהיה אפשר לקרוא את הטבלאות בלי הקוד, וששינוי סדר ב-enum לא ישבור נתונים.
- **`AssignmentNumber` לצד `Version`.** הגרסה עולה בכל שינוי, ולכן אינה מתאימה לפקודות מהתור של הטכנאי. מספר ההקצאה עולה רק כשהאירוע עובר ידיים ([סעיף 5.3](#53-מקביליות)).
- **SQL Server בכל הסביבות.** בפיתוח LocalDB: אותו מנוע ואותן migrations, והמעבר לשרת אחר הוא connection string. LocalDB קיים רק ב-Windows, ולא הרצתי את המערכת מול מהדורה אחרת של SQL Server.

---

## 8. זמן אמת והתראות

המטלה דורשת שני מצבי התראה. הם ממומשים כשני ערוצים נפרדים מעל רשומה אחת במסד.

| | מצב א': משתמש מחובר | מצב ב': משתמש אינו מחובר |
|---|---|---|
| ערוץ | SignalR (WebSocket) | Web Push דרך ה-service worker |
| מי מציג | קוד האפליקציה (toast ורשימה) | הדפדפן (התראת מערכת) |
| עובד כשהדפדפן סגור | לא | כן |
| לחיצה | ניווט בתוך האפליקציה | פתיחת האפליקציה במסך הרלוונטי |

### 8.1 איך השרת יודע באיזה מצב כל משתמש

בשני אותות:

1. **נוכחות.** ה-hub סופר חיבורים פתוחים לכל משתמש (`Presence`). משתמש מחובר כל עוד אחד מהם פתוח (כמה לשוניות או מכשירים).
2. **אישור קבלה.** חיבור פתוח אינו מוכיח שהמשתמש ראה: לשונית ברקע, מחשב רדום או טלפון שאיבד קליטה נראים "מחוברים" עד שפג ה-timeout. לכן הלקוח מאשר כל התראה, ורק אחרי שהציג אותה: הוא קורא אותה (`GET /notifications/{id}`), מציג אותה ברשימה וב-toast, ואז מאשר (`POST /notifications/{id}/received`). קריאה בלי אישור אינה עוצרת את ה-Push.

### 8.2 המעבר בין המצבים

אין מצב-משתמש שצריך לסנכרן. כל התראה מחליטה לעצמה:

```mermaid
sequenceDiagram
    participant C as Command
    participant DB as Notifications table
    participant H as SignalR hub
    participant U as Client (if connected)
    participant W as PushDeliveryWorker
    participant P as Push service

    C->>DB: INSERT notification (same transaction as the change)
    Note over DB: PushDueAt = now + 5s if connected, else now
    C--)H: NotificationAvailable { id }
    H--)U: (only if a connection is open)
    alt client is alive
        U->>DB: GET /notifications/{id}
        Note over U: shows it (list + toast)
        U->>DB: POST /notifications/{id}/received -> ReceivedAt
    end
    W->>DB: every 1s: rows where PushDueAt has passed
    alt ReceivedAt is set
        W->>DB: clear PushDueAt (nothing to send)
    else not confirmed
        W->>P: Web Push to every registered browser
        W->>DB: PushSentAt, clear PushDueAt
    end
```

- משתמש מחובר וער מאשר בדרך כלל הרבה לפני שההשהיה עוברת, ואינו מקבל Push.
- משתמש לא מחובר זכאי ל-Push מיד.
- משתמש ש"נראה מחובר" אבל אינו מאשר מקבל Push אחרי 5 שניות.

ההשהיה (`Notifications:PushDelay`) היא פשרה: קצרה מדי גורמת ל-Push כפול ברשת איטית, וארוכה מדי מעכבת את מי שאינו באמת שם. Push כפול הוא מטרד, והתראה שאבדה היא כשל, ולכן הבחירה נוטה לצד הכפילות. מזהה ההתראה משמש כ-`tag`, כך שהדפדפן מציג אותה פעם אחת.

האישור מצמצם כפילויות ואינו מבטל אותן: אישור שמתעכב מעבר להשהיה מביא גם Push.

האישור חל על המשתמש, לא על מכשיר: אישור מכשיר אחד עוצר את ה-Push לכל המכשירים שלו. לכן הלקוח מאשר רק כשהדף גלוי על המסך (`document.visibilityState`). לשונית ברקע, או אפליקציה בטלפון שהונחה בצד ועדיין מחוברת, מציגות את ההתראה ברשימה בלי לאשר, ואחרי ההשהיה ה-Push מגיע לכל המכשירים. מי שמסתכל על האפליקציה במכשיר אחד אינו מקבל Push במכשירים האחרים, כמו בתוכנות הודעות. ועדיין, אישור פירושו שהאפליקציה הוצגה על המסך, לא שהמשתמש קרא את ההתראה.

### 8.3 איך נשמר ה-Subscription

בטבלת `PushSubscriptions`: המשתמש, ה-endpoint בשירות ה-Push של הדפדפן, שני מפתחות ההצפנה ושם המכשיר. ה-endpoint ייחודי: דפדפן שנרשם שוב תחת משתמש אחר עובר אליו. ביציאה המנוי נמחק מהשרת ומהדפדפן, כדי שהתראות לא יגיעו למשתמש הבא במכשיר. מנוי שהשירות מדווח עליו כלא קיים (404 או 410) נמחק.

השרת מזדהה מול שירותי ה-Push בזוג מפתחות VAPID. התוכן מוצפן מקצה לקצה, ושירות ה-Push אינו יכול לקרוא אותו.

### 8.4 הודעות hub רזות

הודעה נושאת מזהים בלבד (`EventChanged { eventId }`), והלקוח קורא את הנתונים ב-REST.

- **הרשאות במקום אחד.** ה-REST כבר מסנן לפי המשתמש. הודעה שנושאת נתונים הייתה מחייבת לבנות תוכן שונה לכל נמען, וכל טעות שם היא דליפת מידע.
- **עמידות לאובדן ולסדר.** הודעה שאבדה או איחרה אינה משאירה מצב שגוי, כי תמיד נקרא המצב הנוכחי. כל לקוח טוען מחדש בכל פעם שהחיבור עולה.
- **המחיר:** קריאת REST נוספת לכל שינוי.

ה-hub חד-כיווני: ללקוח אין מתודה לקרוא לה, ולכן הוא אינו יכול לבחור נמען או להצטרף לקבוצה. כל הפקודות עוברות ב-REST.

---

## 9. אבטחה ואימות

### 9.1 אימות משתמשים

**הבחירה: cookie session** (`HttpOnly`, `Secure`, `SameSite=Strict`, 12 שעות).

שני הלקוחות מוגשים מאותו origin של ה-API, ואז cookie הוא הפשוט והבטוח ביותר: סקריפט בדף אינו יכול לקרוא אותו, ולכן XSS אינו יכול לגנוב את הסשן. הלקוח שומר רק מי מחובר (שם ותפקיד) כדי לצייר את המסך, לא אישור גישה.

**החלופה, JWT ב-localStorage,** נדחתה: הטוקן חשוף לכל סקריפט בדף, נדרש מנגנון refresh, ו-SignalR מחייב להעביר אותו ב-query string. JWT עדיף כשיש לקוחות מ-origins שונים או אפליקציית native. כאן אין.

**המחיר של cookie** הוא הצורך בהגנת CSRF, בשתי שכבות: `SameSite=Strict`, וטוקן שנשלח ב-cookie וחוזר ב-header (`X-XSRF-TOKEN`) בכל קריאה שמשנה משהו. אתר זר אינו יכול לקרוא את ה-cookie, ולכן אינו יכול לבנות את ה-header.

סיסמאות נשמרות כ-hash של PBKDF2 עם salt לכל סיסמה (`PasswordHasher` של ASP.NET Core).

### 9.2 הפרדת הרשאות, בצד השרת

| שכבה | מה נאכף |
|---|---|
| נקודת הקצה | מדיניות `Dispatcher` על הקצאה, העברה, עדיפות, רשימת טכנאים והכרעה בבקשה |
| ה-Domain | כל פקודה בודקת מי מבקש. גם נקודת קצה ששכחו להגן עליה תיענה בסירוב |
| השאילתות | טכנאי מקבל רק אירועים שהוקצו לו. אירוע של אחר מדווח כ"לא נמצא", כדי לא לחשוף שהוא קיים |
| השדות | שדה שסומן "לסדרן בלבד" (למשל טלפון של מדווח) אינו נשלח לטכנאי |
| ה-hub | ללקוח אין מתודות. ההצטרפות לקבוצת הסדרנים נקבעת לפי התפקיד שב-cookie |

ה-guards בצד הלקוח הם לנוחות המשתמש בלבד.

כל לקוח מוגש תחת קידומת משלו (`/dispatcher`, `/technician`), וה-cookies מוגבלים אליה. הקידומת קובעת רק איזה cookie נשלח. מה שמותר נקבע לפי התפקיד.

### 9.3 אימות בין רכיבים

| ערוץ | מנגנון |
|---|---|
| מקור -> Agent | מפתח API לכל מקור (`X-Api-Key`) |
| Agent -> Backend | סוד משותף (`X-Agent-Key`), נתיב שאינו חלק מה-API של הלקוחות |
| Backend -> שירות Push | חתימת VAPID, תוכן מוצפן |

### 9.4 הצפנת תקשורת

התכנון: TLS בכל הערוצים (מקור ל-Agent, Agent ל-Backend, דפדפן ל-Backend כולל WSS ל-SignalR, ו-Backend לשירותי ה-Push).

**מצב המימוש:** גם סביבת הפיתוח רצה ב-HTTPS, עם תעודת הפיתוח של .NET. ה-Backend וה-Agent מאזינים בכתובת HTTPS בלבד, ה-cookies מסומנים `Secure` תמיד, ה-Backend מפנה HTTP ל-HTTPS (ומוסיף HSTS מחוץ לפיתוח), וה-Agent מסרב לקרוא ל-Backend בכתובת שאינה HTTPS. בקונטיינר התמונה הפוכה: השרת מאזין ב-HTTP, וה-TLS מסתיים לפניו (ב-Cloud Run או ב-reverse proxy). בהרצה מקומית עם `docker-compose` אין מי שמסיים TLS, ולכן היא מיועדת ל-`localhost` בלבד. לסביבת הדגמה בענן כתבתי תסריט פריסה ל-Google Cloud (`deploy-gcp.sh`): Cloud Run מסיים את ה-TLS עם תעודה אמיתית, הסודות נשמרים ב-Secret Manager, והחיבור למסד עובר ברשת הפרטית בלבד. התסריט הורץ, והמערכת עובדת בענן ב-HTTPS אמיתי. לפני ייצור אמיתי עוד נדרש נתיב הקליטה מה-Agent על ממשק פנימי: בתסריט הוא עדיין בכתובת הציבורית של ה-Backend, מוגן במפתח של ה-Agent.

---

## 10. התנהגות כשרכיב אינו זמין

| מה נפל | מה ממשיך לעבוד | מה נעצר | איך מתאוששים |
|---|---|---|---|
| **Backend** | ה-Agent מקבל ושומר דיווחים. הטכנאי ממשיך לעבוד מול העותק המקומי. | הקונסולה (מציגה "החיבור אבד"), התראות, אירועים חדשים על המסך | ה-Agent מוסר את מה שהצטבר. הלקוחות מתחברים מחדש וטוענים הכול. תור הטכנאי נשלח. |
| **Agent** | כל מה שכבר במערכת: הקצאות, סטטוסים, שיחה | קליטת דיווחים חדשים. המקור מקבל שגיאת חיבור. | המקור שולח שוב עם אותו `externalEventId`. דיווח כפול מזוהה. מה שכבר נשמר ב-outbox נמסר. |
| **המסד של ה-Agent** | ה-Backend והלקוחות | קליטה: המקור מקבל שגיאה, ולא `202` | המקור שולח שוב. המקור אינו שומע "התקבל" על דיווח שלא נשמר. |
| **המסד של ה-Backend** | ה-Agent ממשיך לקלוט | כל ה-API | ה-Agent ממשיך לנסות. הלקוחות מנסים שוב. |
| **חיבור SignalR של לקוח** | REST. ההתראות נשמרות ונשלחות כ-Push. | עדכון חי על המסך | חיבור מחדש עם השהיה גדלה, ואז טעינה מחדש של הרשימות |
| **הרשת של הטכנאי** | קריאה וכתיבה מול העותק המקומי. פקודות נכנסות לתור. | אירועים פנויים ובקשות (online בלבד) | סנכרון: שליחת התור ואז משיכה ([סעיף 13](#13-בונוס-עבודת-הטכנאי-במצב-offline)) |
| **שירות ה-Push** | הכול. ההתראה נשארת ברשימה של המשתמש. | התראות למי שאינו מחובר | עד 5 ניסיונות בהשהיה גדלה. המשתמש רואה את ההתראה בכניסה הבאה. |

**העיקרון המשותף:** כל מעבר בין רכיבים הוא "שמור, ואז מסור, ונסה שוב", והצד המקבל מזהה חזרות. זה חוזר שלוש פעמים: outbox ב-Agent, טבלת ההתראות כתור ל-Push, ותור הפקודות במכשיר הטכנאי.

---

## 11. החלטות, חלופות ו-trade-offs

| החלטה | החלופות שנשקלו | למה נבחרה | המחיר |
|---|---|---|---|
| Agent ו-Backend בתהליכים ובמסדים נפרדים | תהליך אחד; מסד משותף | זמינות הקליטה אינה תלויה ב-Backend; אין צימוד לסכמה | שני תהליכים לפרוס ולנטר; עיכוב קל במסירה |
| HTTP + outbox + idempotency בין ה-Agent ל-Backend | message broker; gRPC | אותה הבטחת מסירה בלי תשתית נוספת | retry כתוב ביד; polling של 2 שניות; מופע מסירה יחיד |
| SignalR לזמן אמת | SSE; WebSocket גולמי; polling | חיבור מחדש, קבוצות וזיהוי משתמש מובנים; טבעי ב-.NET | כמה מופעים דורשים backplane ו-sticky sessions |
| הודעות hub רזות (מזהים בלבד) | הודעות שנושאות את הנתונים | הרשאות במקום אחד; עמידות לאובדן הודעה | קריאת REST נוספת לכל שינוי |
| פקודות ב-REST, לא דרך ה-hub | מתודות hub | קודי סטטוס, CSRF, idempotency, הרשאה לכל נתיב; עובד עם תור offline | שני ערוצים במקום אחד |
| cookie session | JWT ב-localStorage | אינו חשוף ל-XSS; origin אחד; פשוט מול SignalR | נדרשת הגנת CSRF; אי אפשר לבטל סשן לפני שפג |
| נעילה אופטימית (גרסה) | נעילת שורות | התנגשויות נדירות; בלי deadlocks | הלקוח צריך לטפל ב-409 |
| פקודת טכנאי נבדקת לפי מצב ומספר הקצאה, לא לפי גרסה | גרסה לכל פקודה | פקודות שנצברו offline אינן יודעות את הגרסה; מספר ההקצאה משתנה רק כשהאירוע עובר ידיים | נדרש `Idempotency-Key` נגד כפילויות; מונה נוסף באירוע |
| Push כגיבוי עם אישור קבלה | Push תמיד; Push רק כשאין חיבור | מעט כפילויות למי שרואה, ובלי אובדן למי ש"נראה מחובר" | השהיה של 5 שניות; טבלה שנסרקת כל שנייה; כפילות עדיין אפשרית |
| מכונת מצבים כטבלה בקוד | ספריית Stateless; State pattern | שמונה מעברים; קריאה ונבדקת במלואה | עותק נוסף בלקוח לצורך הצגת כפתורים |
| שכבת Application מעל `DbContext` ישירות | Repository ו-interface לכל שירות; MediatR | `DbContext` כבר מממש unit of work; פחות עקיפות | הגבול בין השכבות הוא מוסכמה, לא נאכף בקומפילציה |
| נוכחות בזיכרון, מופע Backend יחיד | Redis + backplane | המטלה אינה דורשת סקייל; פחות תשתית | אינו תומך בכמה מופעים |
| השרת כמקור מסמך ה-OpenAPI, ולקוח מיוצר ממנו | contract-first (קובץ YAML שנכתב ביד, כפי שהיה עד 2026-12-05); טיפוסים ביד בשני הצדדים | מקור אחד: ה-DTOs ב-C# והלקוח אינם יכולים לסטות זה מזה, ושינוי בשרת נשבר בקומפילציה של הלקוח. ה-contract-first שירת את בניית הלקוח מול שרת דמה לפני שהיה שרת; כשהשרת קיים, הוא הפך לעותק שני שאיש אינו בודק | ה-API מתוכנן בקוד C#, לא בקובץ חוזה; שרת הדמה עדיין מתוחזק ביד; התיאורים המילוליים של החוזה הישן לא עברו למסמך |
| Signals לניהול state בלקוח | NgRx; TanStack Query | מעט state; העדכון מגיע מה-hub ולא מ-refetch | בלי devtools ו-time travel |
| הקונסולה אינה מנחשת תוצאת פקודה; הטכנאי כן | optimistic בשני הצדדים | הסדרן תמיד online וטעות בהצגה יקרה; לטכנאי אין ברירה בלי קליטה | שתי אסטרטגיות שונות לתחזק |
| local-first לטכנאי (IndexedDB + outbox) | cache של תשובות HTTP ב-service worker | אותו קוד עם ובלי קליטה; פקודות אינן אובדות | מנוע סנכרון ומדיניות קונפליקטים |
| Nx monorepo עם כללי תלות ב-lint | שני repositories; Angular workspace רגיל | שיתוף קוד ואכיפת שכבות | כלי נוסף ותצורה |
| SQL Server LocalDB בפיתוח | SQLite; מסד בזיכרון | אותו מנוע כמו בייצור; הקוד נשען על אינדקסים ייחודיים ועל מספרי שגיאה שלו | LocalDB קיים רק ב-Windows |

---

## 12. תרשים עתידי: מעבר ל-RabbitMQ

**מתי המעבר מוצדק.** כשמתקיים אחד מאלה: כמה Agents באתרים שונים; נפח שבו polling כל 2 שניות ומסירה אחת-אחת אינם מספיקים; צרכנים נוספים לאותם אירועים (דיווח, ארכיון, מערכת חיצונית); או צורך להריץ כמה מופעים של ה-Backend.

```mermaid
flowchart LR
    subgraph Sources["External sources"]
        S["Sensors / call center / SCADA"]
    end

    subgraph AgentBox["Agent (one per site, N instances)"]
        ING["Ingress API"]
        ADB[("Agent DB<br/>outbox")]
        PUB["Outbox publisher<br/>publisher confirms"]
        ING -->|"1. store"| ADB
        ADB -->|"2. read due"| PUB
    end

    subgraph Broker["RabbitMQ (cluster, TLS)"]
        EX{{"exchange<br/>field-events.incoming"}}
        Q[["quorum queue<br/>backend.ingest"]]
        DLX{{"dead-letter exchange"}}
        DLQ[["queue<br/>backend.ingest.dead"]]
        Q2[["queue<br/>future consumers<br/>(reporting, archive)"]]
        EX --> Q
        EX -.-> Q2
        Q -->|"rejected / too many retries"| DLX
        DLX --> DLQ
    end

    subgraph BackendBox["Backend (N instances)"]
        CONS["Ingest consumer<br/>manual ack, prefetch"]
        APP["IncomingEvents<br/>(idempotent, unchanged)"]
        BDB[("Backend DB")]
        HUB["SignalR hub"]
        CONS --> APP --> BDB
        APP --> HUB
    end

    REDIS[("Redis<br/>SignalR backplane<br/>+ presence with TTL")]
    OPS["Operator<br/>alert + replay tool"]

    S -->|"HTTPS + API key"| ING
    PUB -->|"AMQPS publish<br/>IncomingEventV1, persistent"| EX
    PUB -.->|"confirm -> mark Delivered"| ADB
    Q -->|"deliver"| CONS
    CONS -.->|"ack after commit"| Q
    HUB <--> REDIS
    DLQ --> OPS
```

### מה משתנה

| היום | אחרי המעבר |
|---|---|
| `OutboxForwarder` שולח POST ל-Backend ומסמן `Delivered` כשמתקבל 200 | **Outbox publisher** מפרסם ל-exchange ומסמן `Delivered` כשמתקבל publisher confirm מה-broker |
| נקודת הקצה `POST /internal/ingest/events` ב-Backend | **Consumer** (שירות רקע) שקורא מהתור ומאשר (`ack`) רק אחרי ה-commit במסד |
| מצב `Blocked` ב-outbox של ה-Agent | **dead-letter queue** ב-broker, עם התראה למפעיל וכלי להחזרה לתור |
| retry בהשהיה גדלה, כתוב ביד | ה-broker מחזיק את ההודעות; retry מושהה עם תור המתנה (TTL) או `x-delivery-limit` |
| סוד משותף ב-header | משתמש broker לכל Agent עם הרשאת publish בלבד, מעל TLS |
| מופע Backend יחיד | competing consumers: כמה מופעים קוראים מאותו תור |
| נוכחות בזיכרון | Redis: backplane ל-SignalR, ונוכחות עם תוקף |

### מה אינו משתנה

- **ה-outbox ב-Agent נשאר.** גם עם broker צריך לגשר בין "נשמר במסד" ל"פורסם": אם ה-Agent היה מפרסם ישירות מתוך הבקשה, נפילה של ה-broker הייתה מחזירה אותנו לבעיה המקורית. ה-broker מחליף את *ערוץ המסירה*, לא את *השמירה לפני המענה*.
- **הקליטה ה-idempotent ב-Backend נשארת.** RabbitMQ מבטיח at-least-once: הודעה יכולה להגיע פעמיים (נפילה בין העיבוד ל-ack). האינדקס הייחודי על `(SourceId, ExternalId)` ממשיך להיות ההבטחה.
- **ההודעה `IncomingEventV1` נשארת כפי שהיא.** היא כבר מגורסנת ונושאת `MessageId` קבוע.
- **נקודת הכניסה של המקורות, מכונת המצבים, ה-API והלקוחות** אינם מושפעים.

משום כך המעבר הוא החלפה של שני רכיבים (השולח ב-Agent והמקבל ב-Backend) מאחורי אותה הודעה, ולא שינוי ארכיטקטוני. זו גם הסיבה שהיה נכון לדחות אותו: הגבולות שנבחרו היום הם אותם גבולות.

### המחיר של המעבר

רכיב תשתית שצריך להקים באשכול, לאבטח, לגבות ולנטר (עומק התור, קצב צריכה, הודעות ב-DLQ); אובדן הסדר בין הודעות כשיש כמה צרכנים (לאירועים בלתי תלויים זה אינו משנה); וסביבת פיתוח מורכבת יותר (broker מקומי ב-Docker).

---

## 13. בונוס: עבודת הטכנאי במצב Offline

המטלה מבקשת תיאור תיאורטי. הגישה מומשה באפליקציית הטכנאי (`src/libs/technician/data-access-offline`), ולכן התיאור כאן הוא של מה שקיים.

### 13.1 אילו נתונים נשמרים מקומית ואיך

האפליקציה היא **local-first**: המסכים קוראים תמיד מהמסד המקומי, לא מהרשת. אין "מצב offline" נפרד; זה אותו קוד בשני המצבים.

| מה | איפה | למה |
|---|---|---|
| האירועים הפעילים של הטכנאי, עם היסטוריה והודעות | IndexedDB, טבלת `events` | תצוגה בלי קליטה |
| פקודות שעוד לא אושרו (תור יוצא) | IndexedDB, טבלת `outbox`, מפתח עולה | סדר השליחה נשמר |
| פקודות שהשרת דחה | IndexedDB, טבלת `issues` | להציג לטכנאי מה לא התקבל ולמה |
| מי בעל הנתונים במכשיר | IndexedDB, טבלת `settings` | משתמש אחר במכשיר מתחיל ממסד ריק |
| קוד האפליקציה ואריחי מפה | cache של ה-service worker | האפליקציה נפתחת בלי רשת |

IndexedDB נבחר ולא localStorage, כי הוא טרנזקציוני, אסינכרוני ואינו מוגבל ל-5MB.

### 13.2 סנכרון עם חזרת החיבור

```mermaid
sequenceDiagram
    participant T as Technician
    participant L as Local DB (IndexedDB)
    participant E as SyncEngine
    participant B as Backend

    T->>L: command: one transaction updates the event and adds an outbox entry
    Note over T,L: the screen updates at once ("waiting to be sent")
    Note over E: reception returns
    loop push: outbox in order
        E->>B: command + Idempotency-Key
        alt accepted
            B-->>E: 200
            E->>L: delete outbox entry
        else refused (business rule)
            B-->>E: 4xx (for example 403 / 409)
            E->>L: move to issues, delete outbox entry
        else no decision (network failed, or 5xx)
            Note over E: stop, keep the outbox, try at the next sync
        end
    end
    E->>B: pull: my active events
    E->>L: replace the local events with the server's (only if the outbox is still empty)
```

- **שליחה לפני משיכה.** משיכה מחליפה את העותק המקומי, ולכן משיכה מוקדמת הייתה דורסת שינויים שעוד לא נשלחו. מאותה סיבה, אם הטכנאי פעל בזמן שהמשיכה הייתה בדרך, התוצאה שלה אינה נכתבת, והמנוע מבקש סבב נוסף.
- **שגיאת שרת אינה סירוב.** תשובת 5xx, כמו כשל רשת, אינה החלטה על הפקודה. הפקודה נשארת בתור ותישלח שוב. רק סירוב מפורש (4xx) מסיר אותה.
- **`Idempotency-Key`** לכל פקודה. אם הפקודה בוצעה והתשובה אבדה ברשת, שליחה חוזרת מקבלת את אותה תשובה ואינה מבוצעת שוב. השרת שומר את התשובה באותה טרנזקציה של הפקודה.
- **סנכרון אחד בכל רגע.** בקשת סנכרון שמגיעה בזמן ריצה אינה פותחת סנכרון שני; היא מבקשת סבב נוסף.
- **טריגרים:** הפעלת האפליקציה, פקודה חדשה, חזרת קליטה, והודעת hub על שינוי.
- **יציאה אינה מוחקת בשקט.** יציאה מוחקת את העותק המקומי. לפני כן האפליקציה מנסה לשלוח את התור, ואם נשארו שינויים שלא נשלחו, הטכנאי מחליט: להישאר מחובר, או לצאת ולאבד אותם.

### 13.3 קונפליקטים

**המדיניות: השרת מכריע, והטכנאי מיודע. אין מיזוג אוטומטי.**

כל פקודה מהתור נבדקת מול המצב *הנוכחי* בשרת (הסטטוס, מי הטכנאי המוקצה, ומספר ההקצאה), לא מול גרסה.

| מה קרה בשרת בזמן שהטכנאי היה offline | מה קורה לפקודה שלו |
|---|---|
| הסדרן שינה עדיפות | אין קונפליקט. שתי הפעולות מתקבלות. |
| הסדרן שלח הודעה | אין קונפליקט. הודעות מתווספות, אינן דורסות. |
| הסדרן העביר את האירוע לטכנאי אחר | הפקודה נדחית. הטכנאי רואה "האירוע כבר לא מוקצה לך", והאירוע יוצא מהרשימה. |
| הסדרן העביר את האירוע לטכנאי אחר, ואחר כך החזיר אותו | שינוי סטטוס שנכתב לפני ההעברה נדחה (`assignment_changed`), כי הוא מתייחס להקצאה קודמת. הטכנאי רואה את הסיבה, והאירוע נשאר ברשימה במצבו העדכני. |
| הסדרן ביטל או סגר את האירוע | הפקודה נדחית עם הסבר, והאירוע יוצא מהרשימה. |

**למה לא מיזוג (CRDT, last-write-wins לכל שדה).** הפעולות כאן הן מעברי מצב עם משמעות עסקית, לא עריכת טקסט. "התחלתי לטפל" באירוע שהועבר לטכנאי אחר אינו משהו שממזגים; זה מצב שאדם צריך לדעת עליו. last-write-wins היה מאפשר לפקודה ישנה מהתור לדרוס החלטה חדשה יותר של הסדרן.

### 13.4 מה היה צריך להתווסף להרחבה מלאה

- **Background Sync** ב-service worker, כדי שהתור יישלח גם כשהאפליקציה סגורה.
- **חותמת הזמן של הלקוח** בכל פקודה, כדי שההיסטוריה תציג מתי הטכנאי פעל, ולא מתי הפקודה הגיעה לשרת.
- **נקודת קצה אחת לסנכרון** (שינויים מאז נקודת זמן), במקום קריאה לכל אירוע.
- **הגבלת ניסיונות** לפקודה שהשרת עונה עליה 5xx שוב ושוב, כדי שלא תחסום את הפקודות שאחריה.
- **הצפנת הנתונים המקומיים**, אם המכשירים משותפים או עלולים ללכת לאיבוד.

---

## 14. מגבלות ידועות

מה שאינו בנוי או אינו מאומת, לפי חומרה. הרשימה המלאה נמצאת בסעיף 14 של [HANDOVER.md](HANDOVER.md).

| תחום | המגבלה | הכיוון לתיקון |
|---|---|---|
| אבטחה | הגדרות הייצור אינן כתובות: תעודה אמיתית ומאגר סודות. בפיתוח המערכת רצה ב-HTTPS עם תעודת הפיתוח של .NET | [סעיף 9.4](#94-הצפנת-תקשורת) |
| אבטחה | אין הגבלת ניסיונות כניסה ואין נעילת חשבון | rate limiting ונעילה זמנית |
| אבטחה | סשן אינו ניתן לביטול לפני שפג (12 שעות) | בדיקת security stamp מול המסד |
| התראות | Web Push לא אומת בדפדפן אמיתי | בדיקה ידנית ב-build של ייצור מעל HTTPS |
| התראות | אישור קבלה פירושו שהאפליקציה הוצגה על המסך, לא שהמשתמש קרא; Push כפול עדיין אפשרי כשהאישור מתעכב | אישור מפורש של המשתמש, אם יתברר שצריך |
| סקייל | מופע Backend יחיד: נוכחות בזיכרון, בלי backplane | [סעיף 12](#12-תרשים-עתידי-מעבר-ל-rabbitmq) |
| סקייל | מופע מסירה יחיד ב-Agent; עיכוב של עד 2 שניות | איתות מיידי אחרי שמירה; lease על שורות |
| עמידות | פקודה בתור הטכנאי שהשרת עונה עליה 5xx שוב ושוב חוסמת את הפקודות שאחריה | הגבלת ניסיונות, ואז העברה לרשימת הבעיות |
| עמידות | שתי בקשות בו-זמנית עם אותו מפתח idempotency: השנייה מקבלת 500 | לתפוס מפתח כפול ולהחזיר את התשובה השמורה |
| תחזוקה | שלושה עותקים של טבלת המעברים (שרת, לקוח, שרת דמה) | מקור אחד שממנו נוצרים כולם |
| תחזוקה | שרת הדמה מממש את ה-API ביד, ושום דבר לא בודק שהוא תואם ל-`contract/openapi.json` | בדיקה שמריצה את בדיקות ה-e2e גם מול ה-Backend |
| נתונים | שום שורה אינה נמחקת; אין pagination ברשימות | משימת ניקוי; cursor |
| בדיקות | רק בדיקת מערכת אחת רצה מול ה-Agent וה-Backend האמיתיים; שאר בדיקות ה-e2e, כולל עבודה בלי קליטה, רצות מול שרת הדמה | e2e של תור הטכנאי מול ה-Backend |
| סביבה | LocalDB קיים רק ב-Windows. למערכות אחרות יש `docker-compose.yml` עם SQL Server בקונטיינר, שעדיין לא הורץ. המערכת רצה מול LocalDB, ובענן מול Cloud SQL for SQL Server דרך `deploy-gcp.sh` | להריץ את ה-compose ולתקן מה שיתגלה |

---

## 15. שימוש בכלי AI

> **הערה למגיש:** הסעיף נכתב לפי מה שמתועד ב-repository (יומן השינויים והמלכודות ב-HANDOVER). יש לוודא שהוא משקף את מהלך העבודה בפועל, ולהוסיף כלים או מקורות נוספים שהיו בשימוש.

### כלים

- **Claude Code** (Anthropic): כתיבת רוב הקוד, הבדיקות והתיעוד, וסקירת קוד.

### איך נשמרה הבקרה

- **היקף קבוע מראש.** כלל שקבעתי: לבנות רק את מה שהמטלה והעיצוב מראים, ולבחור תמיד בבחירה הקטנה ביותר. כך נמנעו תוספות שהכלי נוטה להציע (רמות עדיפות, SLA, מפה חיה, גרירה להקצאה).
- **מקור אחד ל-API.** בתחילה ה-API הוגדר ב-OpenAPI לפני הקוד, כדי לבנות את הלקוח מול שרת דמה. מאז שהשרת קיים, השרת כותב את מסמך ה-OpenAPI מנקודות הקצה שלו, והלקוח מיוצר ממנו. שינוי בשרת שאינו תואם ללקוח נשבר בקומפילציה.
- **ארכיטקטורה שנאכפת ב-lint.** כללי התלות בין הספריות הם חלק מה-lint, כך שקוד שנכתב על ידי הכלי אינו יכול לחצות שכבה בלי שהבנייה תיכשל.
- **מסמך אחד מעודכן** ([HANDOVER.md](HANDOVER.md)) שהכלי מחויב לעדכן עם כל שינוי, כולל רשימה של מה שלא אומת.
- **הערות בשתי שפות** בכל הקוד, כדי שאוכל לקרוא ולבקר כל בלוק.

### מה נבדק, שונה או נדחה

| ההצעה או המימוש הראשון | מה נעשה | למה |
|---|---|---|
| סשן מבוסס טוקן בצד הלקוח | הוחלף ב-cookie `HttpOnly` עם הגנת CSRF | טוקן ב-localStorage חשוף ל-XSS; שני הלקוחות על אותו origin |
| הודעות hub שנושאות את הנתונים (`EventUpdated`, `MessageAdded`) | הוחלפו בהודעות רזות עם מזהים | הרשאות במקום אחד; אין סיכון לדליפת שדות לטכנאי |
| Web Push לטכנאי בלבד | הורחב לתשתית משותפת לשתי האפליקציות | גם הסדרן חייב לקבל התראה כשהדפדפן סגור |
| Push לכל מי שאינו מחובר | נוסף אישור קבלה מהלקוח | חיבור פתוח אינו מוכיח שהמשתמש ראה |
| אישור קבלה שנשלח לפני שההתראה הוצגה | האישור נשלח רק אחרי קריאה והצגה | אישור מוקדם עצר את ה-Push גם כשדבר לא הוצג |
| אישור קבלה מכל דף מחובר | האישור נשלח רק מדף גלוי | בבדיקה בשני מכשירים ה-Push הגיע רק לאחד: לשונית ברקע אישרה ועצרה את ה-Push לכל המכשירים |
| פקודת טכנאי שנבדקת לפי סטטוס וטכנאי מוקצה בלבד | נוסף מספר הקצאה | פקודה ישנה מהתור הייתה מתקבלת אחרי שהאירוע הועבר וחזר |
| `UsePathBase` פעמיים, פעם לכל קידומת | הוחלף ב-middleware אחד (`UseClientPrefix`) | הראשון בחר נקודת קצה כשהקידומת השנייה עוד בנתיב, וכל קריאה של הטכנאי נענתה 404 |
| TanStack Query לניהול נתוני השרת בלקוח | נדחה | העדכון מגיע מה-hub; פחות חלקים נעים |
| `RealtimeService.connected` שיורה רק בחיבור מחדש | שונה כך שיורה גם בחיבור הראשון | אחרת stores לא נטענו בכניסה |
| שרת הדמה כ-configuration של `serve` | הופרד ל-target משלו | Nx השמיט את ה-configuration, והבדיקות רצו מול השרת הלא נכון |
| Repository ו-interface לכל שירות | נדחה | `DbContext` כבר מממש unit of work; interface רק היכן שיש מימוש שני (`IWebPushSender`, `ICurrentUser`, `TimeProvider`) |

### מה נמצא בסקירה ביקורתית של הקוד

סקירה של הקוד שנוצר העלתה את המגבלות שב[סעיף 14](#14-מגבלות-ידועות), בהן שלוש שלא נראו בבדיקות שהיו אז: הטיפול בשגיאת 500 בתור של הטכנאי, סדר השליחה של הודעות ה-hub ביחס ל-commit, ומרוץ על מפתח idempotency.

שתי הראשונות תוקנו לאחר מכן. ההשפעה של השנייה התבררה רק בבדיקת מערכת עם דפדפן אמיתי מול ה-Agent וה-Backend: הסדרן לא ראה את שינוי הסטטוס של הטכנאי, כי הלקוח קרא את האירוע לפני ה-commit. בדיקת אינטגרציה בתוך התהליך לא נכשלה על כך, וזו הסיבה שנכתבה בדיקת המערכת. המרוץ על מפתח idempotency נשאר פתוח, ומתועד בסעיף 14.
