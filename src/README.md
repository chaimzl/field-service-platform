# Field Service Platform - client

> New to the project, or an AI agent? Read [../docs/HANDOVER.md](../docs/HANDOVER.md) first.
> It maps the whole system; this file only covers running it.

Nx monorepo with the two web clients of the Field Event Management system:

- **dispatcher-web** - the dispatcher console (desktop first, always online, real time).
- **technician-pwa** - the technician app (mobile first, installable, local-first).

Both are standalone Angular apps. Everything they can share lives in `libs/shared`.

## Run it

Requires Node 22.22+ (developed on Node 26).

```bash
npm install
npm run start:mock         # mock server on http://localhost:3000
npm run start:dispatcher   # http://localhost:4200
npm run start:technician   # http://localhost:4300
```

The apps proxy `/api` and `/hubs` to the mock server (`proxy.conf.json`).

### Test users (mock server only)

Every user signs in with the password `1234`.

| User name | Name | Role |
|---|---|---|
| `shira.levi` | שירה לוי | dispatcher |
| `alon.m` | אלון מזרחי | dispatcher |
| `yossi.a` | יוסי אברהם | technician |
| `dana.c` | דנה כהן | technician |
| `avi.l` | אבי לוי | technician |

The full list is in `apps/mock-api/src/seed.ts`.

## API contract

`contract/openapi.yaml` is the single source of truth for the REST API and the SignalR messages.

```bash
npm run api:generate   # Orval: contract -> typed models and Angular services
```

Generated code is never edited by hand:

- models go to `libs/shared/api-models/src/generated`
- REST services go to `libs/shared/data-access-api/src/generated`

`apps/mock-api` implements the same contract in memory (REST + a SignalR-compatible hub), so the
clients run end to end before the real server exists. It also creates an incoming event every
90 seconds; `POST http://localhost:3000/mock/events` creates one on demand.

## Structure

```
apps/
  dispatcher-web/      dispatcher console
  technician-pwa/      technician app (PWA)
  mock-api/            in-memory mock of the server (development tool)
libs/
  shared/
    api-models/            generated API types
    data-access-api/       generated REST services, SignalR connection, error messages
    data-access-notifications/  notifications in real time, Web Push registration, where a notification leads
    util-auth/             session store, route guards, bearer-token interceptor
    util-events/           event rules shared by both apps (statuses, allowed transitions)
    util-e2e/              helpers for the Playwright tests
    ui-design-system/      Tailwind theme and basic components (button, icon, avatar ...)
    ui-events/             event components used by both apps (status pill, stepper, history, chat, map, card)
    feature-login/         sign-in page
    feature-notifications/ notification bell, list and live toasts
  dispatcher/
    data-access-dispatch/        in-memory state of the console (Signals)
    feature-events/              event queue and event screen
    feature-technicians/         technicians dashboard
    feature-assignment-requests/ requests by technicians to take an event
  technician/
    data-access-offline/         local database (Dexie), outbox, sync engine, session
    feature-my-events/           events assigned to me
    feature-event-execution/     event screen: status updates and conversation
    feature-unassigned-events/   unassigned events I can ask for
    feature-profile/             signed-in user, notification settings, connection state
```

### Dependency rules

Enforced by lint (`eslint.config.mjs`):

- **scope** - `shared` code never depends on an app; `dispatcher` and `technician` never depend on each other.
- **type** - `app -> feature -> ui / data-access -> util -> model`; a library depends only on layers below it.

## Notifications

There are two channels, chosen by the server per user:

- **Live** - the user has an open SignalR connection: the notification arrives over the hub and is shown as a toast.
- **Web Push** - no open connection: the browser shows a system notification, also when the app is closed.

Both apps register for Web Push: the dispatcher must hear about a new event, the technician about a
new assignment. The mechanism is shared (`shared/data-access-notifications`); each app supplies what is its own:

- registration of the service worker and its cache rules (`app.config.ts`, `ngsw-config.json`)
- where each kind of notification leads (`notification-target.ts`)

A push click opens `/notifications/open?kind=...&eventId=...`; the app redirects to its own screen for it.
The service worker exists only in production builds, so push cannot be tried with `nx serve`.

## Local-first (technician)

The technician app reads and writes a local database, never the network directly:

1. Every screen reads events from IndexedDB (`TechnicianDb`), so it opens without reception.
2. A command (status change, message) is applied to the local copy and added to an **outbox**, in one transaction.
3. The **sync engine** sends the outbox in order when there is reception, each command with an
   `Idempotency-Key` so a retry is applied once. Then it replaces the local events with the server's version.
4. A command the server refuses (for example the event was transferred meanwhile) is dropped and shown
   to the technician with the reason.

The dispatcher console is online only. Asking for an unassigned event is online only too, because it
needs the dispatcher's answer.

## Commands

```bash
npm run lint               # ESLint, then the check that every comment is in English and Hebrew
npm test                   # unit tests (Vitest)
npx nx run-many -t e2e     # end-to-end tests (Playwright); starts the mock server and the apps
npm run build
```

The end-to-end tests include working without reception: a status change made offline is kept and
reaches the server when reception returns. Stop any running `start:*` servers before running them,
because the test runner starts its own on the same ports.
