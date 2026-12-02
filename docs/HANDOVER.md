# Field Service Platform - Handover

This is the single entry point for any person or AI agent that picks up this project. It tells you
what the system is, where everything lives, which rules are fixed, and what is still open, so you do
not have to read the whole codebase to start working.

## Rules for every agent (mandatory)

These four rules are not suggestions. A change that breaks one of them is not finished.

1. **Read this file before doing anything else**, in full, at the start of every session. Do not start
   from the code.
2. **Update this file in the same change as the code.** Whenever you change the structure, a rule, a
   flow, a command, a term or the project status, edit the matching section here and add one line to
   the [Change log](#15-change-log). If you changed code and this file did not change, ask yourself
   why; the usual answer is that you forgot.
3. **Keep this file and the code comments in step.** They share one vocabulary
   ([section 6](#6-vocabulary)): the same English term, and the same Hebrew term, in both places.
   When you rename a concept in the code, rename it in the comments and here. Do not invent synonyms.
4. **Write every code comment in two languages**: English first, for AI tools and for searching, then
   Hebrew, for the people who maintain the code. The format is in [section 11](#11-code-comments).
   `npm run lint` fails when a comment has no Hebrew part.

Keep this file short: describe *what exists and where*, not *how each line works*. Details belong in
the code, which is commented for that purpose.

Last full review: 2026-12-02.

---

## 1. What this is

A **Field Event Management System**, built as a home assignment. Events arrive from external sources
(sensors, a call center, SCADA), a **dispatcher** assigns each one to a field **technician**, and the
technician handles it and reports back. The demo client is a municipal water corporation; the product
name in the UI is "צומת" (Tzomet). **The UI is Hebrew and right-to-left.**

The assignment's target stack is .NET Core (or Python) + Angular + SQL Server.

| Part | State |
|---|---|
| Client (two Angular apps) | Built (`src/apps`, `src/libs`). |
| API contract | Written (`src/contract/openapi.yaml`, version 0.2.0). Source of truth for client and server. |
| Server (.NET 10): the **Backend** and the **Agent** | Built (`src/server`). SQL Server; in development, LocalDB files inside the repository. |
| Mock server | Built (`src/apps/mock-api`). Implements the same contract in memory. Used by the end-to-end tests and for client work without .NET. |

### What the assignment requires (the scope)

- **Dispatcher**: sees all active events; is notified at once about a new event, *also when the browser
  is closed*; assigns an event to any technician, connected or not; sees a dashboard of technicians
  (connected / not connected) with their events; transfers an event between technicians (both are told);
  can close an event or mark it as priority; is notified when a technician updates an event.
- **Technician**: sees only events assigned to them; is notified on assignment; updates the status along
  defined transitions; can ask for an unassigned event; can send a note.
- **Two notification modes**: live while connected, Web Push while not.
- **State machine** with a history that is shown in the UI.
- **Authentication** and separation of roles.
- **Bonus**: the technician works offline.

### Scope rule (set by the project owner)

Build **only** what the assignment and the design show. Do not add features on your own. Where a choice
is unavoidable, make the smallest one. Things deliberately *not* built: priority levels (priority is a
single on/off flag), SLA timers, a live map of technician locations, drag-and-drop assignment, photos,
signatures, mandatory reasons for status changes.

---

## 2. Repository layout

```
AGENTS.md, CLAUDE.md     loaded automatically by AI tools; they state the mandatory rules and point here
docs/
  HANDOVER.md            this file
  tzomet-screens.html    design catalog: every screen and state (design reference only, not code)
  map/                   map tile images used by the design catalog
src/                     Nx workspace root. Run every command from here.
  contract/openapi.yaml  API contract
  apps/                  the two Angular apps, their e2e projects, the mock server
  libs/                  libraries, grouped by scope: shared / dispatcher / technician
  server/                the .NET solution (FieldService.slnx): Backend, Agent, Domain, tests
    src/                 the four projects (section 5)
    tests/               unit tests of the Domain, integration tests of the Backend
    requests/            an example report to send to the Agent (send-event.http)
    .data/               development database files and generated push keys (not in git)
  tools/                 build and check scripts (API client fix-up, the comment check)
  README.md              how to run, test users, short architecture notes
```

The design catalog is a **design document only**. Open `docs/tzomet-screens.html` in a browser to see
it. Never copy code from it; it is a single HTML file written for looking, not for maintaining.

---

## 3. Run, test, build

All from `src/`. Needs Node 22.22+ (developed on Node 26), the .NET SDK 10 and SQL Server LocalDB
(it comes with Visual Studio and with SQL Server Express). Package manager: npm.

```bash
npm install
npm run build                    # the two client apps (the Backend serves them) and the server

# The whole system, as it is deployed: one origin
npm run start:server             # Backend  http://localhost:5080/dispatcher/  and  /technician/
npm run start:agent              # Agent    http://localhost:5090  (reports from sources enter here)

# Client development with live reload, against the Backend
npm run start:dispatcher         # http://localhost:4200/dispatcher/
npm run start:technician         # http://localhost:4300/technician/

# Client development without .NET, against the mock
npm run start:mock               # mock server  http://localhost:3000
npm run start:dispatcher:mock    # http://localhost:4200/dispatcher/
npm run start:technician:mock    # http://localhost:4300/technician/

npm run lint               # ESLint (includes the architecture rules), then the comment check
npm run lint:comments      # only the comment check: every comment has an English and a Hebrew part
npm test                   # client unit tests (Vitest) and server tests (dotnet test)
npx nx run-many -t e2e     # end-to-end tests (Playwright); starts the mock and the apps itself
npm run api:generate       # regenerate the typed API client from the contract
```

- **One origin, two prefixes.** The console lives under `/dispatcher/`, the technician app under
  `/technician/`, and each calls the API and the hub under its own prefix (`/dispatcher/api/...`).
  The dev servers forward these to the Backend (`src/proxy.conf.json`) or to the mock
  (`src/proxy.mock.conf.json`, the target `serve-mock` of each app).
- **Database.** On its first start in development the Backend creates its database, runs the
  migrations and adds demo data; the Agent creates its own. The files are in `src/server/.data/`.
  To start again from the demo data: stop both servers and run, from `src/server`,
  `dotnet ef database drop --force --project src/FieldService.Backend` (and the same for
  `src/FieldService.Agent`). A real SQL Server is one setting: `ConnectionStrings:Backend` / `ConnectionStrings:Agent`.
- **Send a report** the way a source does: `src/server/requests/send-event.http` (source -> Agent -> Backend -> both clients).
- Test users are the same in the Backend's demo data and in the mock; the list and the development
  password are in `src/README.md`. Each app accepts only users of its own role.
- Development settings (demo password, keys of the Agent and of the sources) are in the two
  `appsettings.Development.json` files. They are development values, not secrets.
- The mock keeps state in memory and creates an incoming event every 90 seconds;
  `POST http://localhost:3000/mock/events` creates one now. The Backend creates no events on its own.
- **Stop the Backend and the Agent before `npm run build` or `npm test`**: a running process locks
  its files and the .NET build fails.
- **Before running e2e, stop any `start:*` server.** The test runner starts its own on the same ports.

Current test status (2026-12-02): see the newest line of the [Change log](#15-change-log).

---

## 4. Tech stack

| Concern | Choice |
|---|---|
| Framework | Angular 22, standalone components, **zoneless**, Signals, OnPush everywhere |
| Monorepo | Nx 24 |
| Styling | Tailwind CSS 4 (theme tokens in CSS), Angular CDK for dialogs and overlays |
| API client | Orval generates types and Angular services from the OpenAPI contract |
| Real time | `@microsoft/signalr` |
| Dispatcher state | Signals store. No TanStack Query (decided against, to keep fewer moving parts) |
| Technician offline | Dexie (IndexedDB) + an outbox + a sync engine |
| PWA / Push | `@angular/service-worker` in both apps |
| Map | Leaflet with OpenStreetMap tiles |
| Client tests | Vitest (unit), Playwright (end to end, against the mock) |
| Server | .NET 10, ASP.NET Core minimal APIs, EF Core 10 (SQL Server), SignalR, cookie authentication |
| Database | SQL Server. In development: LocalDB, with the files in `src/server/.data/` |
| Server tests | xUnit. The Backend tests run the real pipeline, hub and SQL engine in memory (`WebApplicationFactory`) |

---

## 5. Architecture

```
source --report--> Agent --IncomingEventV1--> Backend <--REST + hub--> dispatcher console
                   (its own database)         (its own database)  <--REST + hub--> technician app
                                                    |--Web Push--> browsers
```

### Server (`src/server`)

Two processes, each with its own database. They share no tables; the only thing between them is one
HTTP message.

| Project | What it is | Start reading at |
|---|---|---|
| `FieldService.Domain` | The rules of an event: the state machine, the version, who may do what. Depends on nothing. | `FieldEvent.cs`, `EventStateMachine.cs` |
| `FieldService.IngestContract` | The one message the Agent sends to the Backend. Shared by both, so they cannot drift apart. | `IncomingEvent.cs` |
| `FieldService.Backend` | REST API of both clients, the hub, the entry for reports from the Agent, notifications and Web Push. Also serves the two built client apps. | `Program.cs` |
| `FieldService.Agent` | Receives reports from sources, stores each one in its outbox, and delivers it to the Backend until the Backend confirms. | `Program.cs`, `Ingress/Ingress.cs` |
| `tests/FieldService.Domain.Tests` | Unit tests of the rules. | `EventStateMachineTests.cs` |
| `tests/FieldService.Backend.Tests` | Integration tests: the real Backend in memory, on a LocalDB file of their own. | `Support/BackendFactory.cs` |

Folders of the Backend:

| Folder | What is in it | Start reading at |
|---|---|---|
| `Api` | HTTP: the routes, the session cookie and CSRF protection, problem answers, serving the client apps | `ApiRoutes.cs`, `Session.cs`, `ClientApps.cs` |
| `Application` | The use cases: commands and queries on events, requests, turning a report into an event, idempotent commands, creating notifications | `EventCommands.cs`, `IncomingEvents.cs`, `Notifier.cs` |
| `Persistence` | EF Core context, records that are not part of the Domain, migrations, demo data, choice of database | `BackendDbContext.cs`, `LocalDatabase.cs` |
| `Realtime` | The hub, who is connected, sending hub messages | `EventsHub.cs`, `RealtimePublisher.cs` |
| `Notifications` | The worker that sends Web Push, and the Web Push sender | `PushDeliveryWorker.cs` |

Rules of the server:

- **The Domain decides, the Backend carries.** A status change, an assignment or a version check is a
  method of `FieldEvent`; a rule is never written in a route or a query.
- **One unit of work per command.** The change, its history line, its notifications and (for a
  technician's command) the stored idempotent answer are saved in one transaction. Hub messages are
  sent after the save.
- **One Backend process.** Who is connected (`Presence`) is kept in memory. Several processes would
  need a shared store and a SignalR backplane; that is not built.
- **Both clients are served from the Backend's origin**, each under its **client prefix**
  (`/dispatcher`, `/technician`). `UseClientPrefix` moves the prefix out of the path, so every route
  is written once; the session cookies are limited to the prefix, so one browser can hold a
  dispatcher session and a technician session side by side.

### Client (`src/apps`, `src/libs`)

Two apps share as much as possible. **Anything both apps can use goes in `libs/shared`.**

```
apps/dispatcher-web      desktop-first console, online only, real time
apps/technician-pwa      mobile-first PWA, local-first (works without reception)
apps/mock-api            Node mock of the server (Express + a minimal SignalR hub)
apps/*-e2e               Playwright tests
```

### Dependency rules (enforced by lint, `src/eslint.config.mjs`)

Every project has two tags in its `project.json`.

- **scope**: `shared` never depends on an app-specific library. `dispatcher` and `technician` never
  depend on each other. `tools` is the mock server.
- **type**, from top to bottom: `app -> feature -> ui / data-access -> util -> model`.
  A library may depend only on layers below it. A feature **cannot** import another feature;
  when two features need the same thing, move it down (state to `data-access`, a component to `ui`).
  `e2e` projects use `util` and `model` only.

Import a library only through its alias: `@field-service/<scope>/<library>` (see `src/tsconfig.base.json`).

### Library map

Paths in the last column are relative to the library's `src/` folder
(for example `src/libs/shared/util-auth/src/`).

**shared**

| Library | Type | What is in it | Start reading at |
|---|---|---|---|
| `api-models` | model | Generated API types. Never edit. | `generated/` |
| `data-access-api` | data-access | Generated REST services; the SignalR connection; server error -> Hebrew message | `lib/signalr/realtime.service.ts`, `lib/problem.ts` |
| `data-access-notifications` | data-access | Notifications store (live), Web Push registration, routing of a notification to a screen | `lib/notifications.store.ts`, `lib/push-registration.ts`, `lib/notification-target.ts` |
| `util-auth` | util | Who is signed in (the session itself is a cookie the scripts cannot read), route guards, the interceptor that signs out on `401`, `APP_ROLE` token | `lib/auth.store.ts` |
| `util-events` | util | Event rules: status labels, active statuses, queue order, **the state machine** | `lib/event-transitions.ts` |
| `util-e2e` | util | Playwright helpers: sign in, a small API client for the mock | `lib/e2e-support.ts` |
| `ui-design-system` | ui | Tailwind theme and generic components: button, icon, avatar, alert, dialog, toast, top bar, connection badge, empty state, push card, time | `styles/theme.css`, `index.ts` |
| `ui-events` | ui | Event components used by both apps: status pill, priority flag, stepper, history, chat, map, description, field list, card | `index.ts` |
| `feature-login` | feature | Sign-in page, shared by both apps | `lib/login-page.ts` |
| `feature-notifications` | feature | Notification bell with popover, list, live toasts, full page | `index.ts` |

**dispatcher**

| Library | Type | What is in it | Start reading at |
|---|---|---|---|
| `data-access-dispatch` | data-access | The console's whole state and its commands | `lib/dispatch.store.ts` |
| `feature-events` | feature | Event queue, event screen, actions, assign / transfer / close / cancel dialogs, technicians rail | `lib/events.routes.ts`, `lib/event-detail/` |
| `feature-technicians` | feature | Technicians dashboard | `lib/technicians-page.ts` |
| `feature-assignment-requests` | feature | Requests by technicians to take an event | `lib/requests-page.ts` |

**technician**

| Library | Type | What is in it | Start reading at |
|---|---|---|---|
| `data-access-offline` | data-access | Local database, outbox, sync engine, events store, session start / sign-out | `lib/sync-engine/sync-engine.ts`, `lib/technician-events.store.ts`, `lib/db/technician-db.ts` |
| `feature-my-events` | feature | "My events" list, with pending changes and refused changes on top | `lib/my-events-page.ts` |
| `feature-event-execution` | feature | Event screen, status buttons, finish dialog, chat screen for phones | `lib/event-execution-page.ts` |
| `feature-unassigned-events` | feature | Unassigned events and the request to take one (online only) | `lib/unassigned-events.store.ts` |
| `feature-profile` | feature | Signed-in user, notification settings, connection state | `lib/profile-page.ts` |

Each app itself is thin: `app.config.ts` (providers), `app.routes.ts` (composes the feature
libraries), `shell/` (top bar, navigation, things that live while signed in), `notification-target.ts`.

### Routes

| App | Routes |
|---|---|
| both | `/login`, `/notifications/open` (push click redirect) |
| dispatcher | `/events`, `/events/:eventId`, `/technicians`, `/requests` |
| technician | `/events`, `/events/:eventId`, `/events/:eventId/chat`, `/unassigned`, `/notifications`, `/profile` |

The routes are relative to the app's base address (`baseHref` in its `project.json`): `/dispatcher/`
or `/technician/`. Addresses in the code that must follow it (the API, the hub, a push click) are
written without a leading slash.

---

## 6. Vocabulary

This file and the code comments use the **same words** on purpose, so that a term you read here can be
searched in the code. Search by the identifier in the last column. The Hebrew column is the word used
in the Hebrew part of the comments; keep it consistent too, so a Hebrew reader meets one word per concept.
When you introduce a new concept in the code, name it once in each language, use those names in the
comments, and add a row here.

| Term (English part of comments) | Hebrew term (Hebrew part) | Meaning | Search the code for |
|---|---|---|---|
| event | אירוע | One incident to handle. Called `FieldEvent` in code, never `Event`. | `FieldEvent`, `FieldEventDetails` |
| Backend | ה-Backend | The server process of both clients: API, hub, notifications. | `FieldService.Backend` |
| Agent | ה-Agent | The process that receives reports from sources and delivers them to the Backend. | `FieldService.Agent` |
| source | מקור | The external system an event came from. It identifies itself to the Agent with its own key. | `FieldEventSource`, `source.externalId`, `SourceOptions` |
| report | דיווח | What a source sends to the Agent about one incident. The Backend turns it into an event, once. | `SourceReport`, `IncomingEventV1`, `IncomingEvents` |
| receipt | קבלה | The Agent's answer to a source: the report is stored and will be delivered. Its id lets the source ask what happened. | `Receipt`, `receiptId` |
| Agent outbox | ה-outbox של ה-Agent | Reports the Agent stored and the Backend has not confirmed yet. Not the technician's outbox below. | `OutboxMessage`, `OutboxForwarder` |
| field | שדה, ערך | A labelled value that arrived with an event (a reading, a tag). `abnormal` marks an out-of-range value. | `EventField` |
| status, active, final | סטטוס, פעיל, סופי | See [Domain rules](#7-domain-rules). | `EventStatus`, `ACTIVE_STATUSES`, `isActive` |
| state machine | מכונת המצבים | The table of allowed status moves and who may make each. | `TRANSITIONS`, `canTransition` |
| status change | שינוי סטטוס | One step in an event's life; the history is a list of these. | `StatusChange`, `describeStatusChange` |
| assign / transfer | הקצאה / העברה | Give a new event to a technician / move an assigned event to another one. | `assignEvent`, `transferEvent`, `canAssign`, `canTransfer` |
| assignee | הטכנאי המוקצה | The technician an event is assigned to. | `assignee` |
| priority | עדיפות | A single on/off flag set by a dispatcher. | `priority`, `setEventPriority`, `PriorityFlag` |
| version | גרסה | Counter that grows on every change of an event; used to detect a conflict. | `version`, `expectedVersion`, `version_conflict` |
| acknowledge | אישור קבלה | The assigned technician opened the event for the first time. | `acknowledged`, `acknowledgeEvent` |
| request | בקשה | A technician's request to take an unassigned event. | `AssignmentRequest`, `decideRequest`, `UnassignedEventsStore` |
| unassigned event | אירוע פנוי | An event in status `new`, shown to technicians who may ask for it. | `listUnassignedEvents` |
| command | פקודה | Something the user asks the server to do (assign, change status, send a message). | `OutboxCommand`, the methods of `DispatchStore` |
| problem | בעיה, דחייה | A request the server rejected, with a stable `code`. | `Problem`, `ProblemCode`, `problemOf`, `errorMessage` |
| console | קונסולת הסדרן | The dispatcher app. | `apps/dispatcher-web` |
| queue | תור | The dispatcher's list of events. | `EventQueue`, `EventQueueRow` |
| event screen | מסך האירוע | The screen of one event, in either app. | `EventDetailPage`, `EventExecutionPage` |
| open event | האירוע הפתוח | The event currently shown on the event screen. | `openEvent`, `openEventId` |
| technicians rail / dashboard | רשימת הטכנאים שבצד / לוח הטכנאים | The side list on the events screen / the full technicians screen. | `TechniciansRail`, `TechniciansPage` |
| shell | מסגרת | The frame around every screen of an app: top bar, navigation, long-lived services. | `apps/*/src/app/shell` |
| session | סשן | The signed-in user. On the server it is a cookie; for the technician also the local data and the sync. | `Session`, `AuthStore`, `TechnicianSession` |
| client prefix | קידומת | `/dispatcher` or `/technician`: the path under which a client is served and calls the server. | `UseClientPrefix`, `DispatcherPrefix`, `baseHref` |
| CSRF token | הגנת CSRF | The value of the `XSRF-TOKEN` cookie, repeated in a header on every call that changes something. | `Csrf`, `X-XSRF-TOKEN` |
| connection | חיבור | The SignalR (real-time) connection. | `RealtimeService`, `ConnectionBadge`, `connected`, `Presence` |
| hub message | הודעת hub | A real-time message from the server. It is **thin** (רזה): ids only; the client reads the data over REST. | `RealtimePublisher`, `RealtimeMessages`, `EventRef` |
| reception | קליטה | The device's network. "Without reception" means offline. | `Connectivity` |
| local copy | העותק המקומי | The technician's events as stored on the device. | `TechnicianDb`, `LocalEvent` |
| outbox | תור יוצא | Commands the technician gave that the server has not confirmed yet (on the device). | `OutboxEntry`, `db.outbox` |
| pending | ממתין לשליחה | Waiting to be sent to the server. | `pending`, `pendingSync`, `eventIdsWithPendingChanges` |
| sync, push, pull | סנכרון, שליחה, משיכה | One sync = push the outbox, then pull the server's events. | `SyncEngine`, `pushOutbox`, `pullEvents` |
| idempotency key | מפתח idempotency | The outbox entry's id, sent so that a repeated command is applied once. The server stores the answer under it. | `Idempotency-Key`, `IdempotentCommands` |
| refused (command), issue | פקודה שנדחתה | A queued command the server rejected, kept to show the technician why. | `SyncIssue`, `db.issues`, `refusalReason` |
| notification | התראה | A stored message to one user about something that happened. | `UserNotification`, `NotificationsStore` |
| live toast | הודעה קופצת | A notification shown on screen at the moment it arrives. | `liveToasts`, `NotificationToasts` |
| received (notification) | אישור קבלה של התראה | The client's answer that a notification reached it over the hub. Without it the server sends Web Push. | `receiveNotification`, `ReceivedAt`, `PushDueAt` |
| Web Push | התראת Push | The notification channel that works while the app is closed. | `PushRegistration`, `PushStatus`, `PushCard`, `PushDeliveryWorker` |
| notification target | יעד ההתראה | The screen a notification leads to; decided by each app. | `NOTIFICATION_TARGET`, `notification-target.ts` |
| new arrival | אירוע שזה עתה הגיע | An event that reached the queue in the last few seconds. | `newArrivalIds`, `justArrived` |
| mock | שרת הדמה | The in-memory stand-in for the Backend. | `apps/mock-api` |

---

## 7. Domain rules

**Statuses**: `new`, `assigned`, `inProgress`, `waitingForInfo`, `done`, `cancelled`.
The first four are *active*; the last two are final.

**State machine.** The authority is the server: `server/src/FieldService.Domain/EventStateMachine.cs`.
The client keeps a copy only to decide which buttons to show: `libs/shared/util-events/src/lib/event-transitions.ts`.
The mock has a third copy (`apps/mock-api/src/events.ts`). A change of a rule is made in all three.

| From | To | Who |
|---|---|---|
| new | assigned | dispatcher (the *assign* command) |
| assigned | inProgress | the assigned technician |
| inProgress | waitingForInfo | the assigned technician |
| waitingForInfo | inProgress | the assigned technician |
| inProgress | done | the assigned technician or a dispatcher |
| any active status | cancelled | dispatcher |
| assigned / inProgress / waitingForInfo | assigned (other technician) | dispatcher (the *transfer* command) |

Anything else does not exist. The UI shows only the moves that are allowed; "close" is shown disabled
to the dispatcher when the event is not in progress.

Other rules:

- **Priority** is one boolean. The queue shows priority events first, then the newest.
- **History** shows status changes only (creation, transitions, transfers). Not messages, not priority.
- **Concurrency**: every event has a `version`, an integer that the Domain advances on every change.
  Dispatcher commands must send `expectedVersion`; a mismatch returns `409 version_conflict` and the
  client reloads the event. A technician's command is not checked by version, because it may have
  waited on the device without reception: it is checked by the event's status and by who the
  assignee is, and it carries an idempotency key so that a repeat is applied once.
- **Requests**: a technician may ask for an unassigned event (status `new`). Approving assigns the event and
  rejects the other pending requests for it automatically.
- **Acknowledge**: an assigned event is "new for you" until the technician opens it.
- **A technician sees only their own events**, plus the list of unassigned ones. When an event is
  transferred away, the previous technician is told only that it left (`EventAccessRevoked`).
- A field marked `dispatcherOnly` by its source (for example the reporter's phone) is returned to
  dispatchers only; the server filters it.
- **A report becomes one event.** The Agent stores a report before it answers the source, and the
  Backend recognises a report it already has (by source and external id), so a retry at either step
  never creates a second event.

---

## 8. API contract and generated code

- `src/contract/openapi.yaml` describes the REST API, the error codes and the SignalR messages.
  **Change the contract first**, then run `npm run api:generate`, then fix what the compiler reports.
- Generated code is never edited: models in `libs/shared/api-models/src/generated`, services in
  `libs/shared/data-access-api/src/generated`. A post-generate hook (`tools/use-models-alias.mjs`)
  makes the services import the models through the library alias.
- Model names avoid browser globals: `FieldEvent` (not `Event`), `FieldEventSource`, `UserNotification`.
- Errors are RFC 7807 problem details with a stable `code`; the Hebrew text for each code is in
  `libs/shared/data-access-api/src/lib/problem.ts`.
- The session is a cookie (`fs.session`, `HttpOnly`, 12 hours), so no call carries a token. A call
  that changes something must repeat the `XSRF-TOKEN` cookie in the `X-XSRF-TOKEN` header; Angular's
  `HttpClient` does this on its own for relative addresses. `401` means "sign in again".
- SignalR hub `hubs/events`, server to client only. The messages are **thin**: they carry ids, and
  the client reads the current data over REST. So a message can never show a user something they
  may not see, and a lost message costs nothing once the client reloads.

  | Message | Payload | Sent to |
  |---|---|---|
  | `EventCreated` | `eventId` | dispatchers |
  | `EventChanged` | `eventId` | dispatchers and the assignee |
  | `EventAccessRevoked` | `eventId` | the technician who lost the event |
  | `AssignmentRequestChanged` | `requestId`, `eventId` | dispatchers and the requesting technician |
  | `TechnicianPresenceChanged` | `technicianId`, `online`, `lastSeenAt` | dispatchers |
  | `NotificationAvailable` | `notificationId` | the user it is for |

- The contract between the Agent and the Backend is not in `openapi.yaml`; it is the C# record
  `IncomingEventV1` in `FieldService.IngestContract`, which both projects reference. What a source
  sends to the Agent is `SourceReport` (`FieldService.Agent/Ingress/Ingress.cs`, example in
  `server/requests/send-event.http`).
- The server's API types are written by hand in `Backend/Api/Contracts.cs`, to match the contract.
  Nothing generates or checks them; the Backend tests and the clients are what catch a mismatch.
- The mock server must be kept in step with the contract by hand (`src/apps/mock-api/src/`).
  `hub.ts` is a minimal SignalR-compatible hub, because SignalR has no official Node server;
  the client uses the official library unchanged.

---

## 9. How the main flows work

**A report becomes an event.** A source posts a report to the Agent (`POST /ingress/v1/events`, its
own key in `X-Api-Key`). The Agent stores it in its outbox and only then answers `202` with a
receipt. `OutboxForwarder` delivers it to the Backend (`POST /internal/ingest/events`, the Agent's key
in `X-Agent-Key`) and repeats, with growing pauses, until the Backend answers. `IncomingEvents` creates
the event, its first history line and the notifications for the dispatchers in one transaction; a
report it already has gets the same answer and creates nothing. A report the Backend refuses as
invalid is marked `Blocked` in the outbox and is not sent again.

**Sign-in.** `LoginPage` calls the API under the app's prefix. The Backend accepts only a user of
that client's role (`403` otherwise) and sets two cookies limited to the prefix: the session and the
CSRF token. `AuthStore` remembers only *who* is signed in (in `localStorage`, to draw the screen
before the first answer). `signedInGuard` protects every screen; the interceptor signs out locally on
`401`. Sign-out calls the API, which removes the cookies.

**Real time.** One `RealtimeService` per app. It retries forever. Its `connected` stream fires every
time the connection comes up, *including the first time*; every store reloads on it, because server
messages sent while there was no connection are lost. The hub messages are thin: a store that gets
`EventChanged` reads that event again over REST.

**Dispatcher.** `DispatchStore` loads events, technicians and requests once over REST and is then kept
current by the hub messages. It never guesses the result of a command: it stores what the server
returns. `openEvent` holds the details (history, messages) of the event on screen.

**Technician (local-first).**

1. Screens read events from IndexedDB through `TechnicianEventsStore` (Dexie `liveQuery` -> signals).
2. A command (status change, message, acknowledge) updates the local copy and adds an **outbox**
   entry in one transaction.
3. `SyncEngine.sync()` pushes the outbox in order, each command with an `Idempotency-Key`, and then
   pulls: it replaces the local events with the server's. Push always comes before pull.
4. A network failure leaves the outbox untouched. A command the server refuses is removed and stored
   as an **issue** (`SyncIssue`), shown to the technician with the reason.
5. A sync runs on start, when a command is queued, when reception returns, and on a hub message
   (`EventChanged`, `EventAccessRevoked`). A `401` during a sync keeps the outbox, like no reception.
6. Sign-out sends what is waiting, then erases the local copy. A different user on the same device
   starts from an empty database.

Unassigned events and requests are online only (they need the dispatcher's answer).

**Notifications.** A command creates its notifications in the same transaction as its change
(`Notifier`). After the save, a connected user gets `NotificationAvailable` over the hub; the client
reads the notification by answering `POST /notifications/{id}/received`, and shows the toast.
Web Push is the fallback: a notification that was not received within `Notifications:PushDelay`
(5 seconds) is sent as Web Push by `PushDeliveryWorker`, and a user with no open connection is due
at once. So a user who is connected and looking gets no duplicate push, and a tab that is open but
asleep does not swallow a notification.
`NotificationsStore` holds the list and the live toasts. Each app provides `NOTIFICATION_TARGET`
(`notification-target.ts`): a function that says which screen a notification leads to. A push click
opens `notifications/open?kind=..&eventId=..` (relative to the app's base address), and
`openNotificationGuard` redirects through the same function. Both apps register for push; signing out
removes the subscription. The Backend creates its push keys on first start (`.data/vapid-keys.json`)
unless `Push:PublicKey` / `Push:PrivateKey` are set.

---

## 10. UI conventions

- **Tailwind 4, no config file.** Tokens are CSS variables in
  `libs/shared/ui-design-system/src/styles/theme.css` (light and dark), exposed through `@theme`.
  Use the token utilities (`bg-surface`, `text-ink-2`, `border-line`, `text-crit` ...), not raw colours.
- Custom utilities defined there: `panel` (card), `caption` (small secondary text),
  `data-text` (ids, times, measurements: monospaced and left-to-right), `field` (text input).
- **Class scanning is explicit.** Automatic detection is off (`source(none)`). Each app's `styles.css`
  lists the folders to scan with `@source`. A new library under an existing scope is covered by the
  glob; a new scope or folder needs a new `@source` line, or its classes will be missing.
- Components: standalone, `ChangeDetectionStrategy.OnPush`, signal `input()` / `output()` / `computed()`,
  layout classes on the host element (`host: { class: '...' }`), selector prefix `fs-`.
- Icons: `<fs-icon name="...">` from one SVG sprite (`assets/icons.svg`); add a symbol and its name
  to the `IconName` type.
- Dialogs: `DialogService.open(Component, data)` + `<fs-dialog-frame>`. The dialog performs its own
  command and shows its own error.
- Responsive: phone first, `md:` and up for wide screens. The event screens arrange themselves by the
  width of their own pane with container queries (`@container/detail`, `@min-[620px]/detail:`), not by
  the window width, because side panels take a varying share.
- To hide something on phones only, use `max-md:hidden`. Do not combine `hidden` with a display class
  such as `flex` on the same element: both set `display` and the winner is not predictable.
- Hebrew text: a one-letter prefix before a Latin word or a number needs a hyphen ("מ-SCADA").
  Wrap ids, times and measurements in `data-text` or `<bdi>` so they do not reorder inside Hebrew text.
- Code style asked by the project owner: simple, readable, not clever. Small components, clear names,
  and comments in two languages ([section 11](#11-code-comments)).

---

## 11. Code comments

Every comment has **two parts: English, then Hebrew.** This is mandatory and checked by `npm run lint`
(`src/tools/check-comments.mjs`).

- **English** is for AI tools and for searching. Use the terms of the [Vocabulary](#6-vocabulary).
- **Hebrew** is for the people who maintain the code. It says the same thing in plain Hebrew, starts
  with the marker `עברית:`, and uses the Hebrew terms of the vocabulary. Keep identifiers and
  technical words (`outbox`, `SignalR`, file names) in English inside the Hebrew sentence.
- When you change what a comment says, change both parts. A Hebrew part that no longer matches the
  English part is a bug.
- Write a comment where the *why* is not obvious. Do not narrate what the code plainly does.

The forms:

```ts
/**
 * Who may make a status change.
 * עברית: מי רשאי לבצע שינוי סטטוס.
 */

// Apply the new fields at once, so the next command is sent with the current version.
// עברית: מחילים את השדות החדשים מיד, כדי שהפקודה הבאה תישלח עם הגרסה (version) הנוכחית.
```

```html
<!--
  On a phone the navigation moves to the bottom of the screen.
  עברית: בטלפון הניווט עובר לתחתית המסך.
-->
```

A short label may stay on one line, with a middle dot between the languages:
`/* surfaces · משטחים */`, `// ── commands · פקודות ──`, `<!-- Wide screens: a table · מסכים רחבים: טבלה -->`.

Not checked: generated code, tool configuration files, and lines that are instructions to a tool
(`eslint-disable`, `@param`, `@returns`). The API contract (`contract/openapi.yaml`) is English only,
because it is a specification shared with the server team and copied into generated code.

---

## 12. Where to change what

| I need to... | Go to |
|---|---|
| Add or change an API endpoint or field | `src/contract/openapi.yaml` -> `npm run api:generate` -> Backend (`Api/Contracts.cs`, `Api/ApiRoutes.cs`, `Api/ApiMapper.cs`) -> mock in `apps/mock-api/src/` |
| Change a status rule | `server/src/FieldService.Domain/EventStateMachine.cs` (+ its tests), then the client copy `libs/shared/util-events/.../event-transitions.ts` (+ its spec) and the mock's `events.ts` |
| Change what a command does on the server | `server/src/FieldService.Backend/Application/EventCommands.cs`; the rule itself in `FieldService.Domain/FieldEvent.cs` |
| Change a table or a column | the record or its mapping in `Backend/Persistence/`, then from `src/server`: `dotnet ef migrations add <Name> --project src/FieldService.Backend` |
| Change the text of a notification | `Backend/Application/Notifier.cs` (`NotificationTexts`) |
| Change who gets a hub message | `Backend/Realtime/RealtimePublisher.cs` |
| Change the session or its length | `Backend/Api/Session.cs` |
| Add a source, or change what a source may send | `Agent/appsettings*.json` (`Agent:Sources`), `Agent/Ingress/Ingress.cs` |
| Change the message between the Agent and the Backend | `FieldService.IngestContract/IncomingEvent.cs` (a breaking change is a new `V2` record and route, not an edit) |
| Change the demo data of the Backend | `Backend/Persistence/DemoSeed.cs` (it runs only on an empty database) |
| Add a server test | `server/tests/FieldService.Backend.Tests/`; helpers in `Support/` |
| Change a server error message | `libs/shared/data-access-api/src/lib/problem.ts` |
| Change colours, spacing tokens, fonts | `libs/shared/ui-design-system/src/styles/` |
| Add a generic component | `libs/shared/ui-design-system/src/lib/`, export it in `src/index.ts` |
| Change how an event looks in both apps | `libs/shared/ui-events/src/lib/` |
| Change the dispatcher's event screen | `libs/dispatcher/feature-events/src/lib/event-detail/` |
| Change dispatcher state or a command | `libs/dispatcher/data-access-dispatch/src/lib/dispatch.store.ts` |
| Change the technician's event screen | `libs/technician/feature-event-execution/src/lib/` |
| Change offline behaviour | `libs/technician/data-access-offline/src/lib/sync-engine/sync-engine.ts` (+ its spec) |
| Change what is stored on the device | `libs/technician/data-access-offline/src/lib/db/technician-db.ts` (bump the Dexie version) |
| Change where a notification leads | `apps/<app>/src/app/notification-target.ts` |
| Add a screen | a feature library, then a route in `apps/<app>/src/app/app.routes.ts` and a nav item in `shell/` |
| Change seed data or mock behaviour | `apps/mock-api/src/seed.ts`, `events.ts`, `assignment-requests.ts` |
| Change what the comment check accepts | `tools/check-comments.mjs`, `tools/comment-blocks.mjs` |
| Add an end-to-end test | `apps/<app>-e2e/src/`, helpers in `libs/shared/util-e2e` |

---

## 13. Known pitfalls

- **Service worker and push exist only in production builds.** They cannot be tried with `nx serve`.
  Use `npm run build` and the Backend's address (`http://localhost:5080/technician/`) instead.
- **Do not replace `UseClientPrefix` with two `UsePathBase` calls.** In a `WebApplication` each
  `UsePathBase` chooses the endpoint again; the first one chose the catch-all of the client apps while
  the other prefix was still in the path, and every `/technician/api/...` call answered `404`.
- **Do not run Prettier over a folder.** `.prettierrc` sets only `singleQuote`, so Prettier re-wraps
  every file to 80 columns, and the code is hand-formatted wider. Format only a file you rewrote,
  with `--print-width 120`.
- **A dev server for the mock is a target of its own (`serve-mock`), not a configuration of `serve`.**
  Nx reads the server commands in `playwright.config.mts` and starts those targets itself, but it
  drops the configuration: with `serve:mock` the tests ran against a dev server that forwarded to the
  Backend, and every sign-in failed.
- **A running Backend or Agent locks its files.** Stop them before `npm run build`, `npm test` or `dotnet ef`.
- **The session cookie is not kept on the server.** Sign-out removes it in the browser; a copy of the
  cookie stays valid until it expires (12 hours). A technician who signs out without reception keeps
  the cookie until then, because the call that removes it cannot reach the server.
- **Deleting the `.mdf` files by hand breaks LocalDB**, which still lists the database. Drop it with
  `dotnet ef database drop` (section 3).
- The integration tests replace the clock, the Web Push sender and the push worker's timer
  (`BackendFactory`). A test that needs time to pass calls `Clock.Advance`; it never waits.
- The Backend finds the built client apps in `src/dist/apps` (`Clients:Folder`). Without
  `npm run build`, `/dispatcher/` and `/technician/` answer `404` while the API works.
- The test project pins `Microsoft.AspNetCore.SignalR.Client` to 10.0.15 because of a published
  advisory (GHSA-334f-vvp4-7g6p) in earlier 10.0 versions. The same advisory covers the ASP.NET Core
  runtime: deploy on a patched 10.0 runtime.
- **Lint forbids** a static import of a library that is also lazy-loaded in the routes. Pick one.
- **Lint forbids** feature -> feature imports and relative imports across projects.
- The Angular dev server reloads the page on every rebuild. Automated browser checks must wait for it.
- `sync()` resolves only when everything requested is done. Tests may `await` it.
- The e2e tests create the events they need through the API. Do not make them depend on seed data,
  because the mock's state is shared across tests and runs.
- On Windows with Git Bash, long shell commands that contain Hebrew or backticks break in surprising
  ways. Write such content with a file-writing tool, not through the shell.
- Disk space on the development machine has been tight; `node_modules` and Playwright browsers are large.

---

## 14. Open items

Not done or not verified. Check here before assuming something works.

1. **The server was checked by hand only on the main paths**: a report through the Agent, sign-in
   to both apps, assign, start work, a message, transfer, a request and its approval, all live in two
   browser tabs. Not tried in a browser against the Backend: the technician's offline queue, close and
   cancel, a version conflict between two dispatchers. The Backend tests cover these rules; the
   end-to-end tests run against the mock only.
2. **Web Push was never verified end to end.** The client follows the Angular service worker API, the
   Backend's sending is tested with a stand-in sender, but nobody has yet granted permission in a
   browser and received a real push.
3. **PWA install and loading the app shell without network** were not tried (production build only).
   The manifest icon is an SVG; some browsers may want PNG icons before offering installation.
4. **Dark mode** tokens exist but were not checked visually in the real apps.
5. The technician's event screen and the dispatcher's wide-screen layout were verified by measurements
   and end-to-end tests more than by eye.
6. Dialogs are centred on phones; the design shows a bottom sheet.
7. A phone number inside Hebrew text is displayed with its groups reversed (a bidirectional text
   effect). Not fixed.
8. Unit tests cover the rules, the sync engine and formatting. The stores and components of the
   dispatcher have no unit tests; they are covered by the end-to-end tests only.
9. **Production settings are not written.** There is no deployment, no HTTPS setup, and no real
   secrets: the keys of the Agent and of the sources are development values in
   `appsettings.Development.json`. Users exist only as demo data; there is no screen or API to manage them.
10. **One Backend process only**: presence is in memory and there is no SignalR backplane.
11. The Agent accepts one report format over HTTP. A source that speaks another protocol would need
    its own adapter in the Agent; none is built.
12. Old rows are never removed: stored idempotent answers, delivered outbox messages and read
    notifications grow without limit.
13. The server's API types are kept in step with the contract by hand (section 8).

---

## 15. Change log

Newest first. One line per change that a future reader needs to know about.

| Date | Change |
|---|---|
| 2026-12-02 | **Server built** (`src/server`): Domain, Backend, Agent, on SQL Server LocalDB files in `src/server/.data/`. Contract 0.2.0: the session is a cookie (no token), both clients are served from the Backend under `/dispatcher/` and `/technician/`, the hub messages are thin (`EventChanged`, `EventAccessRevoked`, `NotificationAvailable` replace `EventUpdated`, `MessageAdded`, `NotificationReceived`), and Web Push is sent only when the client did not confirm a notification. Client and mock updated to it. `npm test` and `npm run build` now include the server; the comment check now covers the C# code. The technician's chat screen now says so when its event is no longer theirs (it stayed empty). Status: lint clean (512 comments), 29 client unit tests, 19 Domain tests, 31 Backend tests, 4 end-to-end tests (against the mock), all builds pass. |
| 2026-12-02 | Comments made bilingual (English + Hebrew) in all hand-written code; `npm run lint` now enforces it. The rules for agents at the top of this file became mandatory. Design catalog map tiles added to `docs/map`. |
| 2026-12-02 | Repository reorganised: the Nx workspace moved to `src/`, documents to `docs/`. This file created, with a vocabulary shared with the code comments. |
| 2026-12-02 | Technician app built (local-first, outbox, sync engine). End-to-end tests added, including offline. |
| 2026-12-02 | Web Push made shared infrastructure for both apps, after review: the dispatcher needs it too. |
| 2026-12-02 | `RealtimeService.connected` now fires on the first connection as well; stores reload on it. |
| 2026-12-02 | Dispatcher app built: queue, event screen, dialogs, technicians, requests, notifications. |
| 2026-12-02 | Workspace created: Nx + Angular 22, contract, Orval client, mock server, design system, auth. |
