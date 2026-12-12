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
| API document | Written by the Backend (`src/contract/openapi.json`, version 0.4.0) from its routes. The server is the source of truth; the client is generated from it. The ingest API between the Agent and the Backend has a document of its own (`src/contract/openapi_ingest.json`, version 1.0.0), and the Agent's client is generated from it with NSwag. |
| Server (.NET 10): the **Backend** and the **Agent** | Built (`src/server`). SQL Server; in development, LocalDB files inside the repository. |
| Mock server | Built (`src/apps/mock-api`). Implements the same API in memory, kept in step by hand. Used by the end-to-end tests and for client work without .NET. |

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
  ARCHITECTURE.md        the architecture document the assignment asks for (Hebrew): decisions,
                         alternatives, trade-offs, diagrams, the future move to RabbitMQ, AI usage.
                         It stays at a high level, in prose; file and class names belong in this file
  tzomet-screens.html    design catalog: every screen and state (design reference only, not code)
  map/                   map tile images used by the design catalog
src/                     Nx workspace root. Run every command from here.
  contract/openapi.json  API document of the clients, written by every Debug build of the Backend (do not edit)
  contract/openapi_ingest.json  ingest document (Agent -> Backend), written by the same build; the Agent generates its client from it
  apps/                  the two Angular apps, their e2e projects, the mock server
  libs/                  libraries, grouped by scope: shared / dispatcher / technician
  server/                the .NET solution (FieldService.slnx): Backend, Agent, Domain, tests
    src/                 the three projects (section 5)
    tests/               unit tests of the Domain, integration tests of the Backend and of the Agent
    requests/            an example report to send to the Agent (send-event.http)
    .data/               development database files and generated push keys (not in git)
  backend.Dockerfile     the Backend image: the server with the two built client apps inside it
  agent.Dockerfile       the Agent image
  docker-compose.yml     the whole system on one machine with Docker: SQL Server, Backend, Agent
  deploy-gcp.sh          deploys the whole system to Google Cloud: Cloud Run, Cloud SQL, Secret Manager
  cloudbuild.yaml        builds the two images in Google Cloud Build (deploy-gcp.sh runs it)
  tools/                 build and check scripts (API client fix-up, the comment check)
  README.md              how to run, test users, short architecture notes
```

The design catalog is a **design document only**. Open `docs/tzomet-screens.html` in a browser to see
it. Never copy code from it; it is a single HTML file written for looking, not for maintaining.

---

## 3. Run, test, build

All from `src/`. Needs Node 22.22+ (developed on Node 26), the .NET SDK 10 and SQL Server LocalDB
(it comes with Visual Studio and with SQL Server Express; **Windows only**). Package manager: npm.
Both servers listen on HTTPS only, with the .NET development certificate: run
`dotnet dev-certs https --trust` once on a new machine.

```bash
npm install
npm run build                    # the two client apps (the Backend serves them) and the server

# The whole system, as it is deployed: one origin
npm run start:server             # Backend  https://localhost:5080/dispatcher/  and  /technician/
npm run start:agent              # Agent    https://localhost:5090  (reports from sources enter here)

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
npx nx run-many -t e2e     # end-to-end tests (Playwright); each project starts the servers it needs
npx nx e2e system-e2e      # only the test of the whole system: real Backend, real Agent, real browser
npm run api:generate       # build the Backend (writes both documents in contract/), then regenerate the typed API client
                           # (the Agent regenerates its own client, IIngestClient, on every build of its own)
```

- **One origin, two prefixes.** The console lives under `/dispatcher/`, the technician app under
  `/technician/`, and each calls the API and the hub under its own prefix (`/dispatcher/api/...`).
  The dev servers forward these to the Backend (`src/proxy.conf.json`) or to the mock
  (`src/proxy.mock.conf.json`, the target `serve-mock` of each app).
- **HTTPS on every channel, in development too**: source -> Agent, Agent -> Backend, browser ->
  Backend (REST and the hub). Neither server opens a plain HTTP address, the session cookies are
  marked `Secure`, and the Agent refuses a `Backend:Url` that is not `https`. The only plain HTTP
  left is between the browser and the Angular dev server on `localhost` (a development tool); the
  dev server itself calls the Backend over HTTPS. Containers are a separate case, described next.
- **With Docker, on any operating system**: from `src/`, `docker compose up --build`, then
  `http://localhost:5080/dispatcher/` and `/technician/`; the Agent is on `http://localhost:5090`.
  SQL Server runs in a container too, so the machine needs neither LocalDB, nor Node, nor the .NET
  SDK. It is a development setup: both servers run with `ASPNETCORE_ENVIRONMENT=Development` and
  take the demo settings from `appsettings.Development.json`; the compose file adds only the
  connection strings, the Backend's address for the Agent, and a volume for what must outlive a
  container (`/data`: the keys of the session cookie and the push keys).
  Inside a container a server listens on **plain HTTP**, port 8080, and TLS is expected to end in
  front of it. With compose nothing stands in front, and it still works for two reasons: a browser
  treats `http://localhost` as a secure origin (so the `Secure` cookies and the service worker
  work; Safari may refuse such a cookie, so use Chrome, Edge or Firefox), and the Agent is allowed
  to call the Backend without TLS by `Backend:AllowPlainHttp`, which only the compose file sets,
  for the private network between its containers. From any other address than `localhost` the
  containers need TLS in front of them.
  **The Docker files were not built yet** (open item 18).
- **In Google Cloud**: `deploy-gcp.sh`, run in Cloud Shell from `src/` of a clone. Before the
  first run, create by hand a Cloud SQL for SQL Server instance with a private IP and the two
  databases (the script's opening comment says exactly what). The script builds both images in
  Cloud Build, keeps the passwords and keys in Secret Manager, and runs the Backend and the Agent as
  two Cloud Run services, each with exactly one instance and the CPU always on, reaching the
  database over the private network. The keys of the session cookie and the push keys are kept in a
  Cloud Storage bucket mounted on `/data`. The servers run with the production settings (not
  `Development`), so every setting comes from the script. Cloud Run ends TLS, so the browser gets
  real HTTPS. It was run once, on 2026-12-03, and the system works there (open item 19 says what
  was checked).
- **Database.** On its first start in development the Backend creates its database, runs the
  migrations and adds demo data; the Agent creates its own. The files are in `src/server/.data/`.
  To start again from the demo data: stop both servers and run, from `src/server`,
  `dotnet ef database drop --force --project src/FieldService.Backend` (and the same for
  `src/FieldService.Agent`). A real SQL Server is one setting: `ConnectionStrings:Backend` /
  `ConnectionStrings:Agent`. That path was **not run**: every run so far, tests included, was on
  LocalDB, which exists on Windows only. On another system, set the two connection strings.
- **Send a report** the way a source does: `src/server/requests/send-event.http` (source -> Agent -> Backend -> both clients).
- **Or with the source simulator**: `https://localhost:5090/simulator/`, a page of the Agent for
  people (the reviewers) who want to create an event without a tool. Type a source's key; the
  development key of the source `simulator` is in `Agent/appsettings.Development.json`. The page
  calls the same `POST /ingress/v1/events` as a source and follows the receipt, so its reports take
  the real path. It is on in development, and outside it only when `Simulator:Enabled` is set (the
  Google Cloud script sets it). It is a demo tool added at the project owner's request, not a
  feature of the product.
- Test users are the same in the Backend's demo data (`Persistence/DemoSeed.cs`) and in the mock
  (`apps/mock-api/src/seed.ts`). `src/README.md` does not list them. Each app accepts only users of
  its own role.
- Development settings (demo password, keys of the Agent and of the sources) are in the two
  `appsettings.Development.json` files. They are development values, not secrets.
- The mock keeps state in memory and creates an incoming event every 90 seconds;
  `POST http://localhost:3000/mock/events` creates one now. The Backend creates no events on its own.
- **Stop the Backend and the Agent before `npm run build`, `npm test` or the e2e tests**: a running
  process locks its files and the .NET build fails.
- **Before running e2e, stop any `start:*` server.** The test runner starts its own on the same ports.
- **End-to-end tests are of two kinds.** `dispatcher-web-e2e` and `technician-pwa-e2e` run each app
  against the mock (ports 3000, 4200, 4300). `system-e2e` runs the real thing: it builds the server
  and both client apps, starts a Backend (`https://localhost:5180`) and an Agent
  (`https://localhost:5190`) on database files of their own (`server/.data/*-e2e.mdf`), reports to
  the Agent like a source, and watches the event reach a dispatcher and a technician in two browser
  windows. The targets are `serve-e2e` and `serve-agent-e2e` in `server/project.json`.

Current test status (2026-12-02): see the newest line of the [Change log](#15-change-log).

---

## 4. Tech stack

| Concern | Choice |
|---|---|
| Framework | Angular 22, standalone components, **zoneless**, Signals, OnPush everywhere |
| Monorepo | Nx 24 |
| Styling | Tailwind CSS 4 (theme tokens in CSS), Angular CDK for dialogs and overlays |
| API client | Orval generates types and Angular services from the OpenAPI document that the Backend writes (`Microsoft.AspNetCore.OpenApi`, at build time) |
| Real time | `@microsoft/signalr` |
| Dispatcher state | Signals store. No TanStack Query (decided against, to keep fewer moving parts) |
| Technician offline | Dexie (IndexedDB) + an outbox + a sync engine |
| PWA / Push | `@angular/service-worker` in both apps |
| Map | Leaflet with OpenStreetMap tiles |
| Client tests | Vitest (unit), Playwright (end to end: each app against the mock, and `system-e2e` against the real Backend and Agent) |
| Server | .NET 10, ASP.NET Core minimal APIs, EF Core 10 (SQL Server), SignalR, cookie authentication |
| Database | SQL Server. In development: LocalDB, with the files in `src/server/.data/` |
| Server tests | xUnit. The Backend tests and the Agent tests start the real process inside the test process (`WebApplicationFactory`): the real pipeline and hub, on a real SQL Server LocalDB file of their own |

---

## 5. Architecture

```
source --report--> Agent --IncomingEventV1 (IIngestClient)--> Backend <--REST + hub--> dispatcher console
                   (its own database)         (its own database)  <--REST + hub--> technician app
                                                    |--Web Push--> browsers
```

### Server (`src/server`)

Two processes, each with its own database. They share no tables and no code; the only thing between
them is one HTTP message, which the Backend publishes in `contract/openapi_ingest.json` and the Agent
calls through a client generated from that document.

| Project | What it is | Start reading at |
|---|---|---|
| `FieldService.Domain` | The rules of an event: the state machine, the version, who may do what. Depends on nothing. | `FieldEvent.cs`, `EventStateMachine.cs` |
| `FieldService.Backend` | REST API of both clients, the hub, the entry for reports from the Agent, notifications and Web Push. Also serves the two built client apps. | `Program.cs` |
| `FieldService.Agent` | Receives reports from sources, stores each one in its outbox, and delivers it to the Backend until the Backend confirms. When `Simulator:Enabled` is set it also serves the **source simulator** page (`/simulator/`). In development it serves Swagger UI over its ingress API (`/swagger`). Folders: `Ingress` (the routes, their API document `IngressDocument`, the intake `IReportIntake`, the source adapters in `Ingress/Adapters`), `Outbox` (the outbox and `OutboxForwarder`), `Backend` (the NSwag config and the registration of `IIngestClient`), `Simulator`. | `Program.cs`, `Ingress/IngressRoutes.cs`, `Ingress/ReportIntake.cs` |
| `tests/FieldService.Domain.Tests` | Unit tests of the rules. | `EventStateMachineTests.cs` |
| `tests/FieldService.Backend.Tests` | Integration tests: the real Backend inside the test process, on a LocalDB file of their own. | `Support/BackendFactory.cs` |
| `tests/FieldService.Agent.Tests` | Integration tests: the real Agent inside the test process, on a LocalDB file of its own, with a stand-in Backend that the test turns off, on, or into one that refuses. | `Support/AgentFactory.cs` |

Folders of the Backend:

| Folder | What is in it | Start reading at |
|---|---|---|
| `Api` | HTTP: the routes, the session cookie and CSRF protection, problem answers, serving the client apps | `ApiRoutes.cs`, `Session.cs`, `ClientApps.cs` |
| `Application` | The use cases: commands and queries on events, requests, turning a report into an event, idempotent commands, creating notifications | `EventCommands.cs`, `IncomingEvents.cs`, `Notifier.cs` |
| `Persistence` | EF Core context, records that are not part of the Domain, migrations, demo data, choice of database | `BackendDbContext.cs`, `LocalDatabase.cs` |
| `Realtime` | The hub, who is connected, sending hub messages | `EventsHub.cs`, `RealtimePublisher.cs` |
| `Ingest` | The entry of reports from the Agent: the route, the message (`IncomingEventV1`) and its own API document (`IngestDocument`) | `IngestRoutes.cs`, `IngestContracts.cs` |
| `Notifications` | One round of Web Push delivery (`IPushDelivery` / `PushDelivery`), the worker that runs a round every second (`PushDeliveryWorker`, no rule of its own), and the Web Push sender | `PushDelivery.cs` |

Rules of the server:

- **The Domain decides, the Backend carries.** A status change, an assignment or a version check is a
  method of `FieldEvent`; a rule is never written in a route or a query.
- **One unit of work per command.** The change, its history line, its notifications and (for a
  technician's command) the stored idempotent answer are saved in one transaction.
- **Hub messages leave only after the commit** (`AfterCommit`). A hub message carries only an id and
  the client reads the event at once; a message sent from inside an open transaction makes the client
  read the state from before the command. A command that runs inside a transaction of
  `IdempotentCommands` hands its messages to `AfterCommit`, and they leave when that transaction is committed.
- **The same idempotency key at the same moment runs once.** Two requests with one key (two tabs of
  the technician app with the same outbox) both run the command, and the database lets one in. The
  other fails on the event's version, on a rule, or on the key itself; `IdempotentCommands` then
  rolls back, drops its hub messages (`AfterCommit.Discard`) and answers what the first one stored.
  When no answer is stored under the key, the failure is a real one and goes out as it is.
- **HTTPS only.** The session cookie and the CSRF cookie are always `Secure`; `UseHttpsRedirection`
  and (outside development) HSTS cover a deployment that also opens a plain HTTP address.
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
apps/*-e2e               Playwright tests of one app, against the mock
apps/system-e2e          Playwright test of the whole system: real Backend, real Agent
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
| `util-e2e` | util | Playwright helpers: sign in (either server), a small API client for the mock | `lib/e2e-support.ts` |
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
| `feature-profile` | feature | Signed-in user, notification settings, connection state; the sign-out flow that both sign-out buttons use. Loaded with the app, not lazily, because the shell uses that flow | `lib/profile-page.ts`, `lib/sign-out-flow.ts` |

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
| API document | מסמך ה-API | The OpenAPI description of the clients' API, written by the Backend from its routes. The client is generated from it. | `ApiDocument`, `contract/openapi.json` |
| ingest document | מסמך הקליטה | The OpenAPI description of the one route between the Agent and the Backend, written by the Backend. The Agent's client (`IIngestClient`) is generated from it with NSwag. | `IngestDocument`, `contract/openapi_ingest.json`, `IIngestClient` |
| Agent | ה-Agent | The process that receives reports from sources and delivers them to the Backend. | `FieldService.Agent` |
| source | מקור | The external system an event came from. It identifies itself to the Agent with its own key. | `FieldEventSource`, `source.externalId`, `SourceOptions` |
| report | דיווח | What a source sends to the Agent about one incident. The Backend turns it into an event, once. | `SourceReport`, `IncomingEventV1`, `IncomingEvents` |
| intake | קליטה | The Agent's handling of a report apart from HTTP: identify the source, check, store once, receipt. Every door of the ingress ends in it. | `IReportIntake`, `ReportIntake`, `IntakeResult` |
| source adapter | source adapter | Translates the format of one kind of source into the Agent's report; a source's `Format` names the adapter whose door it reports through. | `ISourceAdapter<T>`, `ScadaAlarmAdapter`, `SourceOptions.Format` |
| receipt | קבלה | The Agent's answer to a source: the report is stored and will be delivered. Its id lets the source ask what happened. | `Receipt`, `receiptId` |
| Agent outbox | ה-outbox של ה-Agent | Reports the Agent stored and the Backend has not confirmed yet. Not the technician's outbox below. | `OutboxMessage`, `OutboxDelivery`, `OutboxForwarder` |
| source simulator | סימולטור המקור | A page of the Agent that sends a report the way a source does, for people who try the system. A demo tool, served only when `Simulator:Enabled` is set. | `SimulatorPage`, `Simulator:Enabled` |
| field | שדה, ערך | A labelled value that arrived with an event (a reading, a tag). `abnormal` marks an out-of-range value. | `EventField` |
| status, active, final | סטטוס, פעיל, סופי | See [Domain rules](#7-domain-rules). | `EventStatus`, `ACTIVE_STATUSES`, `isActive` |
| state machine | מכונת המצבים | The table of allowed status moves and who may make each. | `TRANSITIONS`, `canTransition` |
| status change | שינוי סטטוס | One step in an event's life; the history is a list of these. | `StatusChange`, `describeStatusChange` |
| assign / transfer | הקצאה / העברה | Give a new event to a technician / move an assigned event to another one. | `assignEvent`, `transferEvent`, `canAssign`, `canTransfer` |
| assignee | הטכנאי המוקצה | The technician an event is assigned to. | `assignee` |
| priority | עדיפות | A single on/off flag set by a dispatcher. | `priority`, `setEventPriority`, `PriorityFlag` |
| version | גרסה | Counter that grows on every change of an event; used to detect a conflict. | `version`, `expectedVersion`, `version_conflict` |
| assignment number | מספר ההקצאה | Counter that grows each time the event is given to a technician (assign or transfer). A technician's status change says which assignment it was given in. | `assignmentNumber`, `expectedAssignment`, `assignment_changed` |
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
| received (notification) | אישור קבלה של התראה | The client's confirmation, sent after it put the notification on the screen. Without it the server sends Web Push. Not the same as "read". | `confirmNotificationReceived`, `ReceivedAt`, `PushDueAt` |
| Web Push | התראת Push | The notification channel that works while the app is closed. | `PushRegistration`, `PushStatus`, `PushCard`, `PushDelivery`, `PushDeliveryWorker` |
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
  waited on the device without reception, behind other commands that each change the version. It is
  checked by the event's status, by who the assignee is, and by the **assignment number**; and it
  carries an idempotency key so that a repeat is applied once.
- **Assignment number**: an integer that grows on every assign and every transfer. A technician's
  status change sends `expectedAssignment`, the number the event had when the technician gave the
  command (kept in the outbox entry). Status and assignee alone are not enough: an event that went
  to another technician and came back looks the same, but the old command belongs to the earlier
  round of work. A mismatch returns `409 assignment_changed`. Messages and acknowledge are not guarded.
- **Each role sends its own field on a status change**: a dispatcher `expectedVersion`, a technician
  `expectedAssignment`. A status change without the field of its role is refused with
  `400 validation_failed` (`FieldEvent.ChangeStatus`, and the same in the mock); the other field is ignored.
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

## 8. API document and generated code

- **The server is the source of truth.** Every Debug build of the Backend runs the app once (without
  touching the database: `ApiDocument.IsBeingWritten`) and writes `src/contract/openapi.json` from its
  routes, the types of `Api/Contracts.cs` and `Realtime/HubPayloads.cs`. In development the running
  Backend also serves it at `/openapi/v1.json`, with Swagger UI over both documents at `/swagger`
  (`Swashbuckle.AspNetCore.SwaggerUI`, the way Microsoft documents for `Microsoft.AspNetCore.OpenApi`).
  Outside development neither the documents nor Swagger UI are served. A Release build (the container
  images) does not write the document.
- **The document lists one server per client**: `/dispatcher/api` and `/technician/api`. Swagger UI
  sends "Try it out" to the one picked; the generated client code ignores them and takes its address
  from `orval.config.ts` (`baseUrl: 'api'`, relative to the app's page). In Swagger UI, sign-in and
  reads work with the session cookie; a call that changes something also needs the `X-XSRF-TOKEN`
  header, which Swagger UI does not add.
- **The Agent describes its ingress API too**, in development only: `Ingress/IngressDocument.cs` builds
  the document of the routes under `/ingress/v1` (served at `/openapi/v1.json`), with Swagger UI at
  `https://localhost:5090/swagger`. The source key is typed in the `X-Api-Key` field of each call.
  No client is generated from it, so it is not written to `contract/`.
- **Change the server first**, then run `npm run api:generate` (it builds the Backend, then runs Orval),
  then fix what the compiler reports in the clients, then the mock.
- What decides the generated client (`Api/ApiDocument.cs`, `Api/ApiRoutes.cs`):
  - The tag of a route group is the client service (`.WithTags("events")` -> `EventsService`), the name
    of an endpoint is its method (`.WithName("listEvents")`). Renaming either renames code in the clients.
  - The schema name is the C# type name without `Dto` (`FieldEventDto` -> `FieldEvent`); the exceptions
    are listed in `ApiDocument.SchemaNames`.
  - A property is **required** unless it may be null in C# (`string?`) or its constructor parameter has a
    default value. So the C# nullability of a request record is part of the contract.
  - A route that returns `Results.Json(..., 201)` declares its body with `.Produces<T>(201)`; a route
    that answers `204` returns `TypedResults.NoContent()`. Otherwise the document does not know the answer.
  - The hub payloads, `ProblemCode` (snake_case) and `Problem` are added by `ApiDocument`, because no
    route returns them.
  - Numbers travel only as numbers (`JsonNumberHandling.Strict`), so the document gives them one type.
- The paths in the document are without the `/api` prefix, and the services call them relative to `api`
  (`baseUrl` in `orval.config.ts`), so each app's base address adds its client prefix.
- Generated code is never edited: models in `libs/shared/api-models/src/generated`, services in
  `libs/shared/data-access-api/src/generated`. A post-generate hook (`tools/use-models-alias.mjs`)
  makes the services import the models through the library alias.
- Model names avoid browser globals: `FieldEvent` (not `Event`), `FieldEventSource`, `UserNotification`.
- Errors are RFC 7807 problem details with a stable `code`; the Hebrew text for each code is in
  `libs/shared/data-access-api/src/lib/problem.ts`.
- The session is a cookie (`fs.session`, `HttpOnly`, `Secure`, 12 hours), so no call carries a token. A call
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

- **The contract between the Agent and the Backend is a document of its own**, not a shared project.
  The Backend owns the message (`Ingest/IngestContracts.cs`) and the same Debug build writes
  `src/contract/openapi_ingest.json` (`Ingest/IngestDocument.cs`; served in development at
  `/openapi/ingest.json`). It holds only `POST /internal/ingest/events` (`deliverIncomingEvent`), and the
  `X-Agent-Key` header is described as an API-key security scheme, not as a parameter.
  The ingest route is left out of `contract/openapi.json`, which holds only the clients' API.
- **The Agent generates its client on every build**, with NSwag and not with `OpenApiReference`
  (what Visual Studio's Connected Services add): that item comes from
  `Microsoft.Extensions.ApiDescription.Client`, deprecated in .NET 10, and Microsoft's replacement is
  the generator's own tooling, NSwag with an `.nswag` file among them. `NSwag.MSBuild` runs `Agent/Backend/ingest.nswag`
  on the document and writes `obj/.../IngestClient.g.cs` (the `IIngestClient` interface, the `IngestClient`
  class, the message types and `IngestApiException`, System.Text.Json). The generated file is never
  edited and is not in git. `AddIngestClient` (`Agent/Backend/BackendClient.cs`) registers it as a typed
  client with the address, the 10-second limit and the Agent's key. A change in the Backend reaches the
  Agent as: build the Backend (the document changes), commit the document, build the Agent (the client
  changes, and the compiler reports what no longer fits).
- What a source sends to the Agent is `SourceReport` (`Agent/Ingress/IngressContracts.cs`), or the format
  of a source adapter (`ScadaAlarm`). Examples of both in `server/requests/send-event.http`.
- The mock server must be kept in step with the API by hand (`src/apps/mock-api/src/`). It uses the
  generated models, so a changed type breaks its compilation (`npx tsc --noEmit -p apps/mock-api/tsconfig.json`),
  but nothing checks its behaviour against the Backend.
  `hub.ts` is a minimal SignalR-compatible hub, because SignalR has no official Node server;
  the client uses the official library unchanged.

---

## 9. How the main flows work

**A report becomes an event.** A source posts a report to the Agent (`POST /ingress/v1/events`, its
own key in `X-Api-Key`). The Agent stores it in its outbox and only then answers `202` with a
receipt (the route only translates; `IReportIntake` checks, deduplicates and stores). A SCADA system
posts its own alarm format to `POST /ingress/v1/scada/alarms` instead; `ScadaAlarmAdapter` turns it into
a report and the same intake follows. `OutboxDelivery` (run every two seconds by `OutboxForwarder`) delivers it to the Backend through
`IIngestClient` (`POST /internal/ingest/events`, the Agent's key
in `X-Agent-Key`) and repeats, with growing pauses, until the Backend answers. `IncomingEvents` creates
the event, its first history line and the notifications for the dispatchers in one transaction; a
report it already has gets the same answer and creates nothing. A report the Backend refuses as
invalid is marked `Blocked` in the outbox and is not sent again. When the Backend does not accept the
Agent's own key (`401`, `403`), the fault is in the configuration and not in the report: the Agent
logs an error, stops the round, and the reports stay and wait.

**Sign-in.** `LoginPage` calls the API under the app's prefix. The Backend accepts only a user of
that client's role (`403` otherwise) and sets two cookies limited to the prefix: the session and the
CSRF token. `AuthStore` remembers only *who* is signed in (in `localStorage`, to draw the screen
before the first answer). `signedInGuard` protects every screen; the interceptor signs out locally on
`401`. Sign-out calls the API, which removes the cookies.

**Real time.** One `RealtimeService` per app. It retries forever. Its `connected` stream fires every
time the connection comes up, *including the first time*; every store reloads on it, because server
messages sent while there was no connection are lost. The hub messages are thin: a store that gets
`EventChanged` reads that event again over REST.

**Dispatcher.** `DispatchStore` loads the queue, the technicians and the requests once over REST, each
on its own, so a part that fails does not keep the others off the screen; a read of the queue that gets
no answer is tried twice more. The store is then kept current by the hub messages. It never guesses the result of a command: it stores what the server
returns. `openEvent` holds the details (history, messages) of the event on screen. A read of one
event after a hub message that gets no answer from the server is tried twice more (`refreshEvent`).

**Technician (local-first).**

1. Screens read events from IndexedDB through `TechnicianEventsStore` (Dexie `liveQuery` -> signals).
2. A command (status change, message, acknowledge) updates the local copy and adds an **outbox**
   entry in one transaction.
3. `SyncEngine.sync()` pushes the outbox in order, each command with an `Idempotency-Key`, and then
   pulls: it replaces the local events with the server's. Push always comes before pull. A pull is
   not applied when a command was queued while it was reading from the server; the sync goes one
   more round instead, so the screen never steps back to the state before the technician's last tap.
4. Only an answer that says "no" removes a command. No reception, a `401`, or a failure of the
   server itself (any `5xx`) leaves the outbox untouched. A command the server refuses (`4xx`) is
   removed and stored as an **issue** (`SyncIssue`), shown to the technician with the reason.
5. A sync runs on start, when a command is queued, when reception returns, and on a hub message
   (`EventChanged`, `EventAccessRevoked`).
6. Sign-out erases the local copy, so a different user on the same device starts from an empty
   database. Both sign-out buttons (top bar, profile page) go through `SignOutFlow`: it first tries
   to send what is waiting, and when changes still wait it asks the technician whether to stay signed
   in or to sign out and lose them. A session that ended on its own (`401`) erases nothing.

Unassigned events and requests are online only (they need the dispatcher's answer).

**Notifications.** A command creates its notifications in the same transaction as its change
(`Notifier`). After the commit, a connected user gets `NotificationAvailable` over the hub. The client
answers in two steps: it reads the notification (`GET /notifications/{id}`), puts it on the screen
(list and toast), and only then confirms (`POST /notifications/{id}/received`, `204`). Reading alone
tells the server nothing, so a page that read the notification and failed before showing it still
gets the fallback. The confirmation stops the push for all the user's devices, so a page confirms
only while it is visible (`document.visibilityState`). A page in the background shows the
notification without confirming it, and the push then reaches every registered device.
Web Push is the fallback: a notification that was not confirmed within `Notifications:PushDelay`
(5 seconds) is sent as Web Push by `PushDelivery` (run every second by `PushDeliveryWorker`), and a user with no open connection is due
at once. The confirmation makes a duplicate rare, it does not rule one out: a confirmation that
arrives after the 5 seconds finds the push already sent. A duplicate was chosen over a lost notification.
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
- The dispatcher's event screen on a desktop (`@min-[760px]/detail:`) fills the screen's height. The
  conversation and the history take the row that is left, side by side and the same size, and each
  scrolls inside itself (the composer stays below the messages). Their inner grid is laid over the
  row (`absolute inset-0`), so long content cannot make the row taller. The map takes what the source
  details leave (`EventMap` follows its own box with a `ResizeObserver`). From `md:` up, below that
  width, the two panels have one fixed height (380px). On a phone nothing of this applies.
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
(`eslint-disable`, `@param`, `@returns`). The API document (`contract/openapi.json`) is generated and
English only; its few texts are in `ApiDocument.cs`.

---

## 12. Where to change what

| I need to... | Go to |
|---|---|
| Add or change an API endpoint or field | Backend (`Api/Contracts.cs`, `Api/ApiRoutes.cs` with `.WithName`, `Api/ApiMapper.cs`) -> `npm run api:generate` -> the clients -> mock in `apps/mock-api/src/` |
| Change how the API document is written (names, required fields, hub payloads) | `Backend/Api/ApiDocument.cs` |
| Change a status rule | `server/src/FieldService.Domain/EventStateMachine.cs` (+ its tests), then the client copy `libs/shared/util-events/.../event-transitions.ts` (+ its spec) and the mock's `events.ts` |
| Change what a command does on the server | `server/src/FieldService.Backend/Application/EventCommands.cs`; the rule itself in `FieldService.Domain/FieldEvent.cs` |
| Change a table or a column | the record or its mapping in `Backend/Persistence/`, then from `src/server`: `dotnet ef migrations add <Name> --project src/FieldService.Backend` |
| Change the text of a notification | `Backend/Application/Notifier.cs` (`NotificationTexts`) |
| Change who gets a hub message | `Backend/Realtime/RealtimePublisher.cs` |
| Change the session or its length | `Backend/Api/Session.cs` |
| Add a source, or change what a source may send | `Agent/appsettings*.json` (`Agent:Sources`: id, name, key, `Format`), the rules in `Agent/Ingress/ReportIntake.cs` |
| Add a source with its own format | a class that implements `ISourceAdapter<TPayload>` in `Agent/Ingress/Adapters/` (like `ScadaAlarmAdapter.cs`), its registration in `Agent/Program.cs`, one `MapSourceAdapter<TPayload>(...)` line in `Agent/Ingress/IngressRoutes.cs`, and `Format` on the source in the settings |
| Change the source simulator | `Agent/Simulator/simulator.html` (the page, one file with its style and script), `Agent/Simulator/SimulatorPage.cs` (when and where it is served) |
| Change the message between the Agent and the Backend | `Backend/Ingest/IngestContracts.cs` (+ `IngestRoutes.cs`), build the Backend (writes `contract/openapi_ingest.json`), build the Agent (regenerates `IIngestClient`), fix `Agent/Ingress/ReportIntake.cs` (`ToMessage`). A breaking change is a new `V2` record and route, not an edit |
| Change how the Agent's client is generated | `Agent/Backend/ingest.nswag` (NSwag settings), `Agent/FieldService.Agent.csproj` (the target that runs it) |
| Change how Web Push is delivered | `Backend/Notifications/PushDelivery.cs` (the worker only runs it) |
| Change the demo data of the Backend | `Backend/Persistence/DemoSeed.cs` (it runs only on an empty database) |
| Add a server test | `server/tests/FieldService.Backend.Tests/` or `server/tests/FieldService.Agent.Tests/`; helpers in `Support/` |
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
| Add an end-to-end test of one app | `apps/<app>-e2e/src/` (against the mock), helpers in `libs/shared/util-e2e` |
| Add an end-to-end test of the whole system | `apps/system-e2e/src/`; the servers it starts are the targets `serve-e2e` and `serve-agent-e2e` in `server/project.json` |
| Change how the servers are built and run in containers | `src/backend.Dockerfile`, `src/agent.Dockerfile`, `src/docker-compose.yml`, `src/.dockerignore` |
| Give a server its settings in a container | Environment variables, `__` for `:`. Backend: `ConnectionStrings__Backend`, `Ingest__AgentKey`, `Database__MigrateOnStartup`, `Seed__Enabled`, `Seed__Password`, `Push__PublicKey` and `Push__PrivateKey` (or `Push__KeyFile`), `DataProtection__Folder`, `Clients__Folder`. Agent: `ConnectionStrings__Agent`, `Backend__Url`, `Backend__Key`, `Agent__Sources__0__Id` / `Name` / `ApiKey`, `Database__MigrateOnStartup`, `Simulator__Enabled` |
| Deploy to Google Cloud, or change a setting there | `src/deploy-gcp.sh` (services, settings, secrets), `src/cloudbuild.yaml` (the image build) |
| Change what a sign-out does on the technician's device | `libs/technician/feature-profile/src/lib/sign-out-flow.ts`, `libs/technician/data-access-offline/src/lib/technician-session.ts` |

---

## 13. Known pitfalls

- **Service worker and push exist only in production builds.** They cannot be tried with `nx serve`.
  Use `npm run build` and the Backend's address (`https://localhost:5080/technician/`) instead.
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
- **A running Backend or Agent locks its files.** Stop them before `npm run build`, `npm test`, `npm run api:generate`, the e2e tests or `dotnet ef`.
- **A Debug build of the Backend runs `Program.cs`** to write the API document (the tool
  `GetDocument.Insider`). Anything added to startup that reaches outside the process (the database, a
  file, a network call) must be skipped when `ApiDocument.IsBeingWritten` is true, like
  `Startup.PrepareDatabaseAsync` and `PushDeliveryWorker`.
- **The Agent cannot build without `src/contract/openapi_ingest.json`.** It generates its client from it on
  every build; the Agent image copies `contract/` for that reason (`agent.Dockerfile`). A change to the
  ingest route that is not followed by a Debug build of the Backend leaves the Agent on the old document.
- **A Debug build changes `contract/openapi.json` when the API changed.** Commit it together with the
  server change and the regenerated client; a diff in it that nobody asked for means the API changed.
- **Never send a hub message from inside an open transaction.** The client reads the event the moment
  the message arrives, and the database (read committed snapshot, which EF Core turns on) answers
  with the state from before the command. Go through `AfterCommit`. Only the test with a real browser
  (`system-e2e`) caught this; in the in-process tests the read arrives late enough to pass.
- **An `HttpClient` timeout is a `TaskCanceledException`, not an `HttpRequestException`.** A
  `BackgroundService` that lets any exception leave `ExecuteAsync` stops the whole process (the
  .NET default). So a worker's round catches everything unless the host is stopping
  (`when (!stopping.IsCancellationRequested)`, as `PushDeliveryWorker` and `OutboxForwarder` do), and a call that may
  time out treats a cancellation nobody asked for as a failure (`WebPushSender`).
- **LocalDB is per Windows session.** When `sqllocaldb start` fails with "SQL Server process failed
  to start" (event log: error 575) from a tool's shell, start it from your own terminal; the tests
  must then run in that same session too.
- **The servers have no plain HTTP address.** `http://localhost:5080` does not answer; use `https`.
  A tool that does not read the Windows certificate store (Node, curl from Git Bash) does not trust
  the development certificate: the dev-server proxies set `secure: false`, Playwright sets
  `ignoreHTTPSErrors`, curl needs `-k`.
- **In a container a server listens on plain HTTP**, and TLS ends in front of it. Behind such a
  proxy set `ASPNETCORE_FORWARDEDHEADERS_ENABLED=true`, so the server knows the request came over
  HTTPS. The log line "Failed to determine the https port for redirect" is expected in a container.
- **Outside development nothing is turned on by default**: no migrations at start, no demo data, no
  keys. A container that runs without `ASPNETCORE_ENVIRONMENT=Development` needs every setting of
  the row "Give a server its settings in a container" in section 12.
- **In Google Cloud a secret that exists is not asked again.** To change a password or a key, add a
  version (`gcloud secrets versions add <name> --data-file=-`) and run `deploy-gcp.sh` again.
- **If an e2e run stays on "Waiting for ...:serve-mock to be ready"**, a server from an earlier run
  is still alive on port 3000, 4200 or 4300. Stop it and run again.
- `SyncEngine` starts its first sync from an Angular `effect`, which runs a little after the engine
  is created. Its spec calls `TestBed.tick()` first; without it that sync can start in the middle
  of a test.
- **The session cookie is not kept on the server.** Sign-out removes it in the browser; a copy of the
  cookie stays valid until it expires (12 hours). A technician who signs out without reception keeps
  the cookie until then, because the call that removes it cannot reach the server.
- **Deleting the `.mdf` files by hand breaks LocalDB**, which still lists the database. Drop it with
  `dotnet ef database drop` (section 3).
- The integration tests replace the clock, the Web Push sender and the push worker's timer
  (`BackendFactory`); the Agent's tests replace the clock, the Backend and the forwarder's timer
  (`AgentFactory`). A test that needs time to pass calls `Clock.Advance`; it never waits.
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
  because the mock's state is shared across tests and runs. The databases of `system-e2e` are kept
  between runs too, so its events pile up; its test finds its own event by id.
- On Windows with Git Bash, long shell commands that contain Hebrew or backticks break in surprising
  ways. Write such content with a file-writing tool, not through the shell.
- Disk space on the development machine has been tight; `node_modules` and Playwright browsers are large.

---

## 14. Open items

Not done or not verified. Check here before assuming something works.

1. **In a browser against the real servers, only the main path is automated** (`system-e2e`): a
   report through the Agent, the event and its notification reaching the dispatcher live, assign,
   the assignment reaching the technician live, start work, the change reaching the dispatcher live.
   Checked by hand as well: a message, transfer, a request and its approval, and (by the project
   owner, reported 2026-12-06) the technician's offline queue against the real Backend. Not tried in
   a browser against the Backend: close and cancel, a version conflict between two dispatchers. The
   Backend tests cover these rules, and the offline queue also has a browser test against the mock.
2. **Web Push was verified by hand, not by a test.** In the Google Cloud deployment the
   technician app, with permission granted and the desktop browser closed, showed the system
   notification. The project owner also verified it on a phone and in the dispatcher console with
   the browser closed (reported 2026-12-06; which phone and browser is not recorded here).
3. **PWA install** was verified by hand by the project owner (reported 2026-12-06; production
   build only). Opening the installed app from a cold start without network is not recorded.
   The manifest icon is an SVG; some browsers may want PNG icons before offering installation.
4. **Dark mode** tokens exist but were not checked visually in the real apps.
5. The technician's event screen and the dispatcher's wide-screen layout were verified by measurements
   and end-to-end tests more than by eye.
6. Dialogs are centred on phones; the design shows a bottom sheet.
7. A phone number inside Hebrew text is displayed with its groups reversed (a bidirectional text
   effect). Not fixed.
8. Unit tests cover the rules, the sync engine and formatting. Of the dispatcher's stores and
   components, only the load of `DispatchStore` has a unit test; the rest are covered by the
   end-to-end tests only.
9. **Production settings exist only in the Google Cloud script** (item 19).
   The two container images are described (`backend.Dockerfile`, `agent.Dockerfile`), and
   `deploy-gcp.sh` gives the servers production settings with secrets in Secret Manager. Outside
   it there is no production certificate (the servers use the .NET development certificate), and no real secrets: the keys of the Agent and of
   the sources are development values in `appsettings.Development.json`. Users exist only as demo
   data; there is no screen or API to manage them.
10. **One Backend process only**: presence is in memory and there is no SignalR backplane.
11. The Agent accepts its own report format and one source adapter, SCADA alarms
    (`ScadaAlarmAdapter`), both over HTTP. The SCADA adapter expects the station's address inside the alarm;
    a SCADA system that sends only a station code would need a list of stations. A source that speaks
    another protocol (MQTT, files) would need an adapter that reads from its channel; none is built.
12. Old rows are never removed: stored idempotent answers, delivered outbox messages and read
    notifications grow without limit.
13. The mock is kept in step with the API by hand (section 8); the compiler checks its types, nothing
    checks its behaviour. The API document has no descriptions of the operations and fields (the old
    hand-written contract had them); the rules are in this file and in the code comments.
14. **Two SQL Servers were run: LocalDB (Windows only, in development and in every test) and
    Cloud SQL for SQL Server (the Google Cloud deployment).** `docker-compose.yml` uses SQL
    Server 2022 in a container, and it was never started (item 18). What was tried: a connection string that names a database on
    the LocalDB engine, without a file; the server created the database and ran the migrations.
15. **A queued command that the server keeps failing on (`5xx`) holds the technician's outbox.** A
    failure is not a refusal, so the command is kept and tried again on every sync, and the commands
    behind it wait. There is no limit and no way for the technician to drop it, except signing out.
16. *Closed on 2026-12-12 (the number is kept, other items are referred to by number).* The same
    idempotency key sent twice at the same moment is handled: see the rules of the server in
    section 5. What stays open: the test sends the two requests together but cannot force them to
    overlap, so a run can pass without the race having happened (before the fix it failed on the
    first run).
17. Events that were in a database before the `AssignmentNumber` migration have number 0, also
    when they are assigned. Commands on them still match, because the device reads the same 0.
18. **The Docker files were built and run only in Google Cloud** (Cloud Build and Cloud Run, item
    19); `docker-compose.yml` was never started. Docker is not installed on the development
    machine. Checked without it: the build and publish commands that the Dockerfiles run; both
    servers started from their published output the way a container starts them (plain HTTP,
    settings from environment variables, a database created by name from a connection string, keys
    kept in a given folder); in a browser on `http://localhost`: sign-in, the live connection, and
    a report sent to the Agent reaching the console, with the Agent calling the Backend over plain
    HTTP. Not checked: the SQL Server container and its health check, the volumes of the compose
    file, an ARM machine (where the SQL Server image runs through emulation), and Safari.
19. **The Google Cloud deployment was run once** (2026-12-03, region `me-west1`). Checked by
    hand: both images built in Cloud Build, both services started on Cloud SQL over the private
    network and created their tables, both apps work over real HTTPS, a report sent to the Agent
    with a source's key became an event that reached the dispatcher live with its notification, and
    the technician app showed a Web Push on a desktop browser that was closed. PWA install and Web Push on a
    phone were verified later by the project owner (items 2 and 3). Not checked: that the keys kept
    in the bucket survive a restart, and a second run of the script. A second run replaces all the settings and secrets of both services, so a
    source added by hand to the Agent is lost unless it is also added to `SOURCES` in the script.
    The source simulator was added after that run; it reaches the cloud with the next run of the
    script, which also creates the key of its source (`source-key-simulator`). The connection to the database
    is encrypted but trusts the server's certificate without checking it
    (`TrustServerCertificate=True`); it travels only inside the private network. The Backend's
    entry for reports from the Agent is on its public address, protected by the Agent's key.

---

## 15. Change log

Newest first. One line per change that a future reader needs to know about.

| Date | Change |
|---|---|
| 2026-12-12 | **The Agent's delivery round is a service of its own, like push delivery in the Backend.** At the project owner's request: the rules of delivery moved from `OutboxForwarder` to the new scoped `IOutboxDelivery` / `OutboxDelivery` (`Outbox/OutboxDelivery.cs`), and `OutboxForwarder` only runs a round every two seconds, as `PushDeliveryWorker` runs `IPushDelivery`. A round returns how many reports it handled. `ForwardDueAsync` is no longer a public method of the hosted service: `AgentFactory` asks DI for `IOutboxDelivery`. The forwarder's catch now stops only on shutdown (`!stopping.IsCancellationRequested`), the same rule as the push worker. No behavior changed. Status: lint clean (642 comments), all tests pass (client, 23 Domain, 41 Backend, 21 Agent), all builds pass. Not run again: the end-to-end tests. |
| 2026-12-12 | **A Web Push timeout no longer stops the Backend.** Found while reading the code: `WebPushSender` caught only `PushServiceClientException` and `HttpRequestException`, and an `HttpClient` timeout throws `TaskCanceledException`; `PushDeliveryWorker` let every `OperationCanceledException` through, so it left `ExecuteAsync` and the host stopped. Now the sender answers `Failed` for a cancellation nobody asked for (the round tries it again with its backoff), and the worker catches everything unless the host is stopping. New `WebPushSenderTests` (the real sender against a push service that throws: a timeout is `Failed`; a shutdown still cancels); the timeout test failed before the fix, which also shows the push library does not wrap the timeout. New pitfall in section 13. Status, together with the idempotency fix below: lint clean (639 comments), 34 client unit tests, 23 Domain tests, 41 Backend tests, 21 Agent tests, all builds pass. Not run again: the end-to-end tests. There is no test of the worker itself (the tests remove it). |
| 2026-12-12 | **The same idempotency key sent twice at the same moment is handled** (open item 16, now closed). Before, the second request answered `500` (an uncaught `DbUpdateException` on the key of `HandledCommands`) or `409`. Now `IdempotentCommands` catches a `ProblemException` or a `DbUpdateException` of the command, rolls back, drops the waiting hub messages (new `AfterCommit.Discard`) and, when an answer is stored under the key by then, returns it; otherwise the failure goes out unchanged. New Backend test (a status change and a message, each sent twice together: both answers succeed, one history line, one message); it failed before the fix. Status: lint clean (634 comments), 34 client unit tests, 23 Domain tests, 39 Backend tests, 21 Agent tests, all builds pass. Not run again: the end-to-end tests (against the mock and `system-e2e`). Not deployed. |
| 2026-12-06 | **ARCHITECTURE names the established terms.** At the project owner's request, `docs/ARCHITECTURE.md` says "frontend-first" again (with contract-first, mock server, code-first) and names each known pattern where it describes one, instead of a Hebrew paraphrase: store-and-forward, exponential backoff, idempotent consumer, poison message, anti-corruption layer, dependency rule, rich domain model, optimistic concurrency, ABA problem (the reason for the assignment number), allow-list and deny by default, audit trail, event notification against event-carried state transfer, double-submit cookie, RBAC, defense in depth, graceful degradation, competing consumers, least privilege, server wins, delta sync, head-of-line blocking. Each was checked against the code or this file (the retry delay is `2^attempts` seconds up to a minute; the CSRF check compares the `XSRF-TOKEN` cookie with the header). The rule for that document from now on: where a known term fits, use it. No decision and no code changed. |
| 2026-12-06 | **Verification status corrected.** The project owner reported that four things listed as not verified were verified by hand and work: Web Push on a phone, Web Push in the dispatcher console with the browser closed, PWA install, and the technician's offline queue against the real Backend. Updated: open items 1, 2, 3 and 19 here, section 1 of `docs/ARCHITECTURE.md` (the level "built but not verified" is gone; it now says the automated test covers the main path and the rest was checked by hand), and the Web Push paragraph of `src/README.md`. No automated test was added for them. |
| 2026-12-06 | **ARCHITECTURE rewritten in a plainer voice.** At the project owner's request (it read as machine-written: too much detail, dense with identifiers), `docs/ARCHITECTURE.md` was rewritten at a high level, as the assignment allows: first-person prose instead of bold-labelled bullets, about a third shorter, far fewer tables and code identifiers, no numbered subsections. No decision changed. Removed as detail that lives here or in the code: the table of the Agent's code structure, the Nx layers diagram and library list, the sequence diagrams of notifications and of the offline sync, most columns of the ER diagram, the list of build stages. Kept short: the API documents and Swagger UI (now a paragraph in the Backend section), NSwag over Connected Services (in the Agent section). The decisions table has three columns (decision, rejected, price); the reasons are in the sections. Sections are renumbered: 1 scope, 2 system, 3 Agent, 4 Backend, 5 client, 6 state machine, 7 data model, 8 real time, 9 security, 10 failures, 11 decisions, 12 RabbitMQ, 13 offline; older lines of this log use the old numbers. Checked: the internal links resolve and the five Mermaid diagrams parse. No code changed, so lint, tests and builds were not run. |
| 2026-12-06 | **ARCHITECTURE shortened.** At the project owner's request, sections 15 (known limitations) and 16 (use of AI tools) were removed from `docs/ARCHITECTURE.md`, with their lines in its table of contents. The opening section "תהליך בניית הפתרון" still describes how the AI tools were used; the open items here (section 14) still list what is not verified. |
| 2026-12-06 | **Swagger UI in the Agent.** At the project owner's request, the Agent serves an OpenAPI document of its ingress API (`Ingress/IngressDocument.cs`, the routes under `/ingress/v1`, each with its name and its answers: `202` with a `Receipt`, the problems) and Swagger UI over it at `/swagger`, in development only. ARCHITECTURE has a new section 5.4 on the API documents and Swagger UI, and two rows in the decisions table: NSwag.MSBuild over Connected Services, and Swagger UI over the built-in documents. |
| 2026-12-06 | **Swagger UI.** At the project owner's request, the Backend serves Swagger UI over both API documents at `/swagger`, in development only (`Swashbuckle.AspNetCore.SwaggerUI` 11.0.1, as Microsoft documents for `Microsoft.AspNetCore.OpenApi`). The clients' document now lists one server per client (`/dispatcher/api`, `/technician/api`) instead of the relative `api`, so "Try it out" reaches the API; the generated client code is unchanged (its address comes from `orval.config.ts`). Also written down: why the Agent uses NSwag.MSBuild and not `OpenApiReference` (deprecated in .NET 10). |
| 2026-12-06 | **README closed for submission.** The demo users section (user names and password) was removed from `src/README.md`. "Send an event" now gives three ways: the source simulator as numbered steps, `send-event.http` (with the SCADA alarm), and curl. Updated facts: Cloud SQL ran, Web Push was tried on a desktop browser in the cloud, a second run of the cloud script replaces `SOURCES`; added `npx nx e2e system-e2e`, `npm run api:generate`, `contract/` and `send-event.http`. |
| 2026-12-05 | **ARCHITECTURE closed for submission.** A new opening section, "תהליך בניית הפתרון" (how the solution was built: the three AI tools and their roles, the AI-oriented repository with this file and `AGENTS.md`, front first). A new section 6, "הלקוח" (the client architecture: Nx and its dependency rules, standalone and zoneless Angular with OnPush, Signals stores with RxJS only at the boundaries, the generated API layer, design, PWA, tests); the sections after it moved down by one (the AI section is now 16), and the RabbitMQ section stays at the project owner's request. Corrected against the code and this file: Web Push was verified on a desktop browser in the cloud (not "never"), production settings exist in the Google Cloud script, the system also ran on Cloud SQL, a technician also sees unassigned events, the AI section lists ChatGPT and Gemini and no longer has a note to the submitter. |
| 2026-12-05 | **The Agent calls the Backend through a generated client; intake and push delivery are services; one source adapter.** At the project owner's request: (1) The shared project `FieldService.IngestContract` is gone. The Backend owns the message (`Ingest/`) and writes a second document, `contract/openapi_ingest.json` (one route, `deliverIncomingEvent`; `X-Agent-Key` as an API-key security scheme, read from the request instead of bound as a parameter). The Agent generates `IIngestClient` / `IngestClient` from it on every build with `NSwag.MSBuild` 14.8.0 (`Agent/Backend/ingest.nswag`; `NSwag.ApiDescription.Client` was not used because it pulls `Microsoft.Extensions.ApiDescription.Client`, which is deprecated and warns), registered as a typed client by `AddIngestClient`. `OutboxForwarder` depends only on `IIngestClient` and decides by `IngestApiException.StatusCode`; the behaviour is unchanged. `agent.Dockerfile` copies `contract/`. (2) The Agent's intake moved out of the routes into `IReportIntake` / `ReportIntake`; the routes only translate `IntakeResult` into HTTP. (3) `PushDeliveryWorker` only runs `IPushDelivery` / `PushDelivery` every second. (4) An example source adapter: `ISourceAdapter<T>`, `ScadaAlarmAdapter`, `POST /ingress/v1/scada/alarms`; `SourceOptions.Format` decides the door of a key (403 at the wrong one); the development source `scada-pumps` has `Format: scada-alarm`. 4 new Agent tests. ARCHITECTURE: sections 2, 4.1, 4.2, 4.4, 4.5, 4.7, a new 4.8, 5.1, 8.2, 9.3, 11, 14. |
| 2026-12-05 | **The client is generated from the server.** At the project owner's request the Backend became the source of the API document: every Debug build writes `contract/openapi.json` from the routes (`Microsoft.AspNetCore.OpenApi` and `Microsoft.Extensions.ApiDescription.Server` 10.0.15; 10.0.4 pulls a `Microsoft.OpenApi` with a published advisory), and `npm run api:generate` builds the Backend and runs Orval on it. The hand-written `contract/openapi.yaml` was removed. New `Api/ApiDocument.cs` (names without `Dto`, required = not nullable and no default, hub payloads and problem added, paths without `/api`, OpenAPI 3.0); every route got `.WithName` (the old operation ids), each group `.WithTags`, the `204` routes `TypedResults.NoContent()`, the `201` routes `.Produces<T>(201)`. Server changes that the clients can see: request records state the contract's required fields as non-nullable (`AssignRequest.TechnicianId`, `LoginRequest`, `SendMessageRequest.Text`, push subscription fields); numbers are accepted only as numbers (`JsonNumberHandling.Strict`). The generated client changed only in types: `FieldEvent.description` and `FieldEventSource.agentName` are required, optional request fields may be `null`, `FieldEventDetails` is one flat type, and the unused `EventStateFilter`, `FieldEventResponse`, `ProblemResponse`, `IdempotencyKeyParameter` are gone. The mock accepts `null` for the optional fields. ARCHITECTURE decision updated. Status: lint clean (602 comments), 34 client unit tests, 23 Domain tests, 38 Backend tests, 17 Agent tests, 6 end-to-end tests (5 against the mock, `system-e2e` against the real Backend and Agent), all builds pass; a Release build does not write the document. Not checked: `/openapi/v1.json` on a running Backend (the build-time document was checked), the container images, and the Google Cloud deployment (it still runs the code from before). |
| 2026-12-05 | **Fixes after a code review.** (1) A status change must carry the field of its role: a dispatcher `expectedVersion`, a technician `expectedAssignment`; without it the server answers `400 validation_failed`. Before, both were optional and a command without them skipped the check, although the rule said a dispatcher must send the version. Enforced in `FieldEvent.ChangeStatus` and in the mock; the clients already sent the right field. Contract 0.3.1 (descriptions only). The demo data sends the fields as well. (2) `DispatchStore.load()` reads the queue, the technicians and the requests each on its own; before, one `forkJoin` meant that a failed read of the technicians kept the queue off the screen. The queue's read is tried twice more when it gets no answer (the same rule as `refreshEvent`). New tests: Domain and Backend (a status change without its field is refused), and a first unit test of `DispatchStore` (the queue shows when the technicians fail). Status: lint clean (591 comments), 34 client unit tests, 23 Domain tests, 38 Backend tests, 17 Agent tests, the 5 end-to-end tests against the mock, all builds pass. Not run again: `system-e2e`. Not deployed: the Google Cloud deployment still runs the code from before. |
| 2026-12-03 | **Push reaches every device.** Found in the cloud: a user signed in on two devices got the push on one only. Any connected page confirmed a notification, even a tab in the background, and a confirmation stops the push for all the user's devices. Now `NotificationsStore` confirms only while the page is visible. New tests: the store (visible confirms, hidden does not) and the Backend (two devices both get the push). Status: lint, client tests, Domain 22, Backend 37, Agent 17, `system-e2e` and the build pass. Not verified: two real devices; it needs a new deployment. |
| 2026-12-03 | **Dispatcher event screen fits a desktop screen.** The conversation and the history are the same size with or without content, fill the height that is left and scroll inside; the message composer stays outside the scroll. The source details are more compact, and the map takes the rest of its column. On a phone nothing changed. Checked by measurement against the mock at 1920×920, 1920×650, 1280×800 and 375×812. Status: lint, all tests and the build of both apps pass. Not checked: the real Backend, and dark mode by eye. |
| 2026-12-03 | **Source simulator.** At the project owner's request, a demo page for the reviewers: the Agent serves `/simulator/` when `Simulator:Enabled` is set (on in development and in the Google Cloud script). It sends a report to the Agent's own ingress with a source's key and follows the receipt; ready-made reports, a resend that shows the same receipt. New source `simulator` in development and in `deploy-gcp.sh`. Status: lint clean (584 comments), 31 client unit tests, 22 Domain tests, 36 Backend tests, 17 Agent tests (2 new: the page exists only when turned on, and then reports to the ingress), `system-e2e` passes, all builds pass. Tried by hand in a browser against the local Agent and Backend: a wrong key (401, nothing stored), a report that reached the console with the source "סימולטור", a resend that got the same receipt. The deploy script was run only against the stand-in for `gcloud`; the simulator is not in the cloud yet. |
| 2026-12-03 | **Google Cloud deployment run.** `deploy-gcp.sh` ran once and the system works in Google Cloud: both apps over HTTPS, a report through the Agent reaching the dispatcher live, and a Web Push on a closed desktop browser. Open items 2, 9, 14, 18 and 19 updated. No code changed. Not verified: a phone (PWA install, push, offline). |
| 2026-12-02 | **Google Cloud deployment, scripted.** New: `src/deploy-gcp.sh` (Cloud Build, Artifact Registry, Secret Manager, a Cloud Storage bucket for the keys, two Cloud Run services on the private network of a Cloud SQL for SQL Server instance) and `src/cloudbuild.yaml`. No server code changed. Status: lint clean (579 comments), 31 client unit tests, 22 Domain tests, 36 Backend tests, 15 Agent tests, all builds pass; the end-to-end tests were not run again (no code changed since the line below). **Not verified: nothing was deployed yet**; the script was run only against a stand-in for `gcloud` (open item 19). |
| 2026-12-02 | **Containers.** New: `src/backend.Dockerfile` (the server with both built client apps), `src/agent.Dockerfile`, `src/docker-compose.yml` (SQL Server 2022, Backend, Agent; a development setup for any operating system) and `src/.dockerignore`. Server changes: the Agent accepts a plain HTTP `Backend:Url` only when `Backend:AllowPlainHttp` is set (the compose file sets it, for its private network); the Backend keeps the keys of the session cookie in `DataProtection:Folder` when one is given. Status: lint clean (579 comments), 31 client unit tests, 22 Domain tests, 36 Backend tests, 15 Agent tests, 6 end-to-end tests (5 against the mock, 1 against the real system), all builds pass. **Not verified: the Docker files were never built** (no Docker on the development machine; open item 18 lists what was checked instead). |
| 2026-12-02 | **Fixes after an architecture review.** Contract 0.3.0. (1) A notification is now read (`GET /notifications/{id}`), shown, and only then confirmed (`POST .../received`, `204`); before, one call did both, so a page that failed before showing it still stopped the Web Push. (2) **Assignment number**: a technician's status change sends `expectedAssignment` and is refused with `assignment_changed` when the event was assigned again since (migration `AssignmentNumber`). (3) Technician offline: any `5xx` keeps the command in the outbox; a pull is not applied over a command queued while it was reading; both sign-out buttons ask before erasing changes that were not sent. (4) **HTTPS on every channel in development**; both servers have no plain HTTP address and the cookies are `Secure`. (5) Hub messages of a command with an idempotency key now leave after its commit (`AfterCommit`); found by the new test of the whole system. (6) The Agent logs an error and stops the round when the Backend does not accept its key; the console tries a failed read of an event again. (7) New tests: `FieldService.Agent.Tests`, and `apps/system-e2e` (real Backend, Agent and browser). Status: lint clean (575 comments), 31 client unit tests, 22 Domain tests, 36 Backend tests, 12 Agent tests, 6 end-to-end tests (5 against the mock, 1 against the real system), all builds pass. Not verified: a real Web Push in a browser, PWA install, another SQL Server than LocalDB. |
| 2026-12-02 | Architecture document added (`docs/ARCHITECTURE.md`, Hebrew, Mermaid diagrams): what is built and what is only designed, the alternatives considered for each decision, the data model, behaviour when a component is down, a future diagram with RabbitMQ, the offline answer, known limitations and the use of AI tools. A decision that changes must be changed there too. No code changed. |
| 2026-12-02 | **Server built** (`src/server`): Domain, Backend, Agent, on SQL Server LocalDB files in `src/server/.data/`. Contract 0.2.0: the session is a cookie (no token), both clients are served from the Backend under `/dispatcher/` and `/technician/`, the hub messages are thin (`EventChanged`, `EventAccessRevoked`, `NotificationAvailable` replace `EventUpdated`, `MessageAdded`, `NotificationReceived`), and Web Push is sent only when the client did not confirm a notification. Client and mock updated to it. `npm test` and `npm run build` now include the server; the comment check now covers the C# code. The technician's chat screen now says so when its event is no longer theirs (it stayed empty). Status: lint clean (512 comments), 29 client unit tests, 19 Domain tests, 31 Backend tests, 4 end-to-end tests (against the mock), all builds pass. |
| 2026-12-02 | Comments made bilingual (English + Hebrew) in all hand-written code; `npm run lint` now enforces it. The rules for agents at the top of this file became mandatory. Design catalog map tiles added to `docs/map`. |
| 2026-12-02 | Repository reorganised: the Nx workspace moved to `src/`, documents to `docs/`. This file created, with a vocabulary shared with the code comments. |
| 2026-12-02 | Technician app built (local-first, outbox, sync engine). End-to-end tests added, including offline. |
| 2026-12-02 | Web Push made shared infrastructure for both apps, after review: the dispatcher needs it too. |
| 2026-12-02 | `RealtimeService.connected` now fires on the first connection as well; stores reload on it. |
| 2026-12-02 | Dispatcher app built: queue, event screen, dialogs, technicians, requests, notifications. |
| 2026-12-02 | Workspace created: Nx + Angular 22, contract, Orval client, mock server, design system, auth. |
