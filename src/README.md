# Field Service Platform

> New to the project, or an AI agent? Read [../docs/HANDOVER.md](../docs/HANDOVER.md) first.
> It maps the whole system; this file only covers running it.
>
> The architecture document (decisions, alternatives, trade-offs, diagrams, use of AI tools) is
> [../docs/ARCHITECTURE.md](../docs/ARCHITECTURE.md).

One Nx workspace with the whole Field Event Management system:

- **dispatcher-web** - the dispatcher console (desktop first, always online, real time).
- **technician-pwa** - the technician app (mobile first, installable, local-first).
- **server** - the .NET solution: the **Backend** (API, real-time hub, notifications) and the
  **Agent** (receives reports from external sources and delivers them to the Backend).
- **mock-api** - an in-memory stand-in for the Backend, for the end-to-end tests and for client work without .NET.

## Run it

Requires Node 22.22+ (developed on Node 26), the .NET SDK 10 and SQL Server LocalDB
(it comes with Visual Studio and with SQL Server Express). LocalDB exists on Windows only.

Both servers listen on HTTPS only, with the .NET development certificate. Trust it once:

```bash
dotnet dev-certs https --trust
```

```bash
npm install
npm run build          # builds the two client apps and the server
npm run start:server   # Backend on https://localhost:5080
npm run start:agent    # Agent   on https://localhost:5090
```

Then open:

- the dispatcher console: https://localhost:5080/dispatcher/
- the technician app: https://localhost:5080/technician/

The Backend serves both client apps from its own address, each under its prefix, and each app calls
the API under the same prefix. One browser can be signed in to both at the same time.

On its first start the Backend creates its database (`server/.data/`, not in git), runs the
migrations and adds demo data. The Agent creates its own database the same way.

### Run it with Docker, on any operating system

LocalDB exists on Windows only. With Docker nothing else is needed on the machine, not even Node
or the .NET SDK:

```bash
docker compose up --build
```

Then open http://localhost:5080/dispatcher/ and http://localhost:5080/technician/. The Agent is on
http://localhost:5090. To start again from the demo data: `docker compose down -v`.

- It runs three containers: SQL Server 2022, the Backend (with both client apps inside it) and the
  Agent. Starting it accepts the license terms of Microsoft's SQL Server image.
- It is a development setup, with the same demo users and development keys as a local run.
- The source simulator is at http://localhost:5090/simulator/ (see "Send an event" below).
- The containers listen on plain HTTP. On `localhost` a browser still treats the page as secure,
  so sign-in and the service worker work; use Chrome, Edge or Firefox (Safari may refuse the session
  cookie over HTTP). From another machine it will not work without TLS in front of the containers.
- On an ARM machine (Apple silicon) Docker runs the SQL Server image through emulation.
- With curl, send a report to `http://localhost:5090/ingress/v1/events`.

This setup was written without Docker on the development machine and **was not run yet**. The
servers were checked in the same configuration without containers; see open item 18 in
[../docs/HANDOVER.md](../docs/HANDOVER.md).

### Deploy it to Google Cloud

`deploy-gcp.sh` puts the whole system on Google Cloud: the Backend (with both apps) and the Agent
on Cloud Run, the databases on Cloud SQL for SQL Server. Run it in Cloud Shell, which already has
`gcloud` and `git`:

```bash
git clone <this repository>
cd field-service-platform/src
gcloud config set project <project id>
bash deploy-gcp.sh
```

Before the first run, create in the console a Cloud SQL for SQL Server instance named
`field-service-sql`, with a private IP (Private Service Access on the network `default`) and no
public IP, and in it the databases `FieldService_Backend` and `FieldService_Agent`.

- The first run asks for the instance's password and for the password of the demo users, and keeps
  both in Secret Manager. It generates the keys of the Agent and of the sources.
- It builds the images in Cloud Build (about 15 minutes) and prints the addresses at the end.
- The source simulator is at `<Agent address>/simulator/`. Its key, to give the reviewers:
  `gcloud secrets versions access latest --secret=source-key-simulator`.
- Running it again deploys the current code and keeps the database and the secrets it created. It
  replaces the settings of both services, so a source added to the Agent by hand must also be added
  to `SOURCES` in the script. A second run was not tried yet.
- What it creates costs money while it exists, even when nobody uses it: the database, and two
  services that always keep one instance running.

This script was run once and the system works in Google Cloud; open item 19 in
[../docs/HANDOVER.md](../docs/HANDOVER.md) lists what was checked there and what was not.

### Send an event

Events enter the system the way they do in production: a source reports to the Agent, the Agent
delivers to the Backend, and both clients see it at once. With the Backend and the Agent running,
there are three ways to send one.

**1. The source simulator** (no tool needed). The Agent serves a demo page that reports the way a
source does:

1. Start the Backend and the Agent: `npm run start:server`, then `npm run start:agent`.
2. Sign in to the dispatcher console (https://localhost:5080/dispatcher/), to watch the event arrive.
3. Open the simulator: https://localhost:5090/simulator/ (with Docker: http://localhost:5090/simulator/).
4. Type a source's key. In development it is the key of the source `simulator`, in
   `server/src/FieldService.Agent/appsettings.Development.json`.
5. Pick a ready-made report or write one, and send.

The page shows the receipt until the Backend confirms it, and the event appears in the console at
the same time. The page exists only when `Simulator:Enabled` is set: it is on in development, in the
Docker setup and in the Google Cloud script (there its key is in Secret Manager, see above).

**2. `server/requests/send-event.http`** holds ready requests (it runs from Visual Studio, Rider or
the VS Code REST Client): a report, the question about its receipt, and a SCADA alarm in SCADA's own
format, sent through its source adapter (`POST /ingress/v1/scada/alarms`, with the key of the source
`scada-pumps`).

**3. curl**, where `report.json` holds the body of the report in that file:

```bash
curl -X POST https://localhost:5090/ingress/v1/events \
  -H "X-Api-Key: dev-key-pressure" -H "Content-Type: application/json" \
  --data-binary @report.json
```

The keys of the development sources are in `server/src/FieldService.Agent/appsettings.Development.json`.
A curl that does not read the Windows certificate store (the one in Git Bash, for example) does not
know the development certificate; add `-k` there.

### Start again from the demo data

Stop both servers, then from `server/`:

```bash
dotnet ef database drop --force --project src/FieldService.Backend
dotnet ef database drop --force --project src/FieldService.Agent
```

The next start creates the databases again. Do not delete the files in `server/.data/` by hand:
LocalDB would still list the databases.

### A real SQL Server

Set `ConnectionStrings:Backend` and `ConnectionStrings:Agent` (two databases). Nothing else should
change: it is the same engine and the same migrations. Besides LocalDB, the system ran on Cloud SQL
for SQL Server (the Google Cloud script). `docker-compose.yml` does the same with SQL Server in a
container.

## Client development

With live reload, against the running Backend:

```bash
npm run start:dispatcher   # http://localhost:4200/dispatcher/
npm run start:technician   # http://localhost:4300/technician/
```

Without .NET, against the mock:

```bash
npm run start:mock              # mock server on http://localhost:3000
npm run start:dispatcher:mock   # http://localhost:4200/dispatcher/
npm run start:technician:mock   # http://localhost:4300/technician/
```

The dev servers forward `/dispatcher/api`, `/dispatcher/hubs`, `/technician/api` and
`/technician/hubs` to the Backend (`proxy.conf.json`) or to the mock (`proxy.mock.conf.json`).
The dev servers themselves are plain HTTP on localhost; the proxy calls the Backend over HTTPS.
The mock keeps its state in memory and creates an incoming event every 90 seconds;
`POST http://localhost:3000/mock/events` creates one on demand.

## API contract

The Backend is the source of truth. Every Debug build of the Backend writes `contract/openapi.json`
from its routes and the types of `Api/Contracts.cs` (see `Api/ApiDocument.cs`); the payloads of the
real-time messages and the problem answer are in it too. In development the running Backend also
serves it at `https://localhost:5080/openapi/v1.json`. The mock implements the same API by hand.

**Swagger UI** shows both documents at https://localhost:5080/swagger (development only). Pick a
document at the top, and under "Servers" the client whose prefix to call (`/dispatcher/api` or
`/technician/api`). Sign-in and reads work from there; a call that changes something also needs the
`X-XSRF-TOKEN` header, which Swagger UI does not add. The Agent has its own Swagger UI, over the
routes sources report to, at https://localhost:5090/swagger (development only); type the source's key
in the `X-Api-Key` field.

The same build writes `contract/openapi_ingest.json`: the one route the Agent calls on the Backend
(`https://localhost:5080/openapi/ingest.json` in development). The Agent generates its client from it
with NSwag on every build of its own (`IIngestClient`, see `FieldService.Agent/Backend/ingest.nswag`), so
the Agent references no project of the Backend. It uses `NSwag.MSBuild` and not Visual Studio's
Connected Services (`OpenApiReference`), whose package is deprecated in .NET 10.

```bash
npm run api:generate   # builds the Backend (writes both documents), then Orval -> models and Angular services
```

Stop a running Backend first: it locks its files and the build fails.

Generated code is never edited by hand:

- models go to `libs/shared/api-models/src/generated`
- REST services go to `libs/shared/data-access-api/src/generated`

## Structure

```
contract/
  openapi.json         API document of the clients, written by every Debug build of the Backend (do not edit)
  openapi_ingest.json  document of the ingest route; the Agent generates its client from it
apps/
  dispatcher-web/      dispatcher console
  technician-pwa/      technician app (PWA)
  mock-api/            in-memory mock of the Backend (development tool)
  dispatcher-web-e2e/  end-to-end tests of the console, against the mock
  technician-pwa-e2e/  end-to-end tests of the technician app, against the mock (includes offline)
  system-e2e/          one end-to-end test against the real Agent and Backend
libs/
  shared/
    api-models/            generated API types
    data-access-api/       generated REST services, real-time connection, error messages
    data-access-notifications/  notifications in real time, Web Push registration, where a notification leads
    util-auth/             who is signed in, route guards, sign-out on 401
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
backend.Dockerfile     the Backend image: the server with the two built client apps inside it
agent.Dockerfile       the Agent image
docker-compose.yml     the whole system on one machine: SQL Server, the Backend, the Agent
deploy-gcp.sh          deploys the whole system to Google Cloud
cloudbuild.yaml        builds the two images in Google Cloud Build (deploy-gcp.sh runs it)
server/
  requests/send-event.http        ready requests to the Agent: a report, its receipt, a SCADA alarm
  src/
    FieldService.Domain/          the rules of an event: state machine, version, assignment number, who may do what
    FieldService.Backend/         API, session, hub, notifications, Web Push; serves the client apps
    FieldService.Agent/           receives reports from sources (and SCADA alarms, through an adapter), keeps them in an outbox, delivers them
  tests/
    FieldService.Domain.Tests/    unit tests of the rules
    FieldService.Backend.Tests/   integration tests: the real Backend in the test process, on its own database file
    FieldService.Agent.Tests/     integration tests: the real Agent in the test process, with a fake Backend
```

### Dependency rules of the client

Enforced by lint (`eslint.config.mjs`):

- **scope** - `shared` code never depends on an app; `dispatcher` and `technician` never depend on each other.
- **type** - `app -> feature -> ui / data-access -> util -> model`; a library depends only on layers below it.

## Session

The session is a cookie that scripts cannot read, sent over HTTPS only, limited to the app's prefix. A call that changes
something also carries a CSRF token in a header, which Angular adds on its own. The client stores
only who is signed in, never a token.

## Real time

The server tells the clients *that* something changed, not *what*: a hub message carries only ids
(`EventChanged { eventId }`), and the client reads the current data over REST. A technician who loses
an event is told only that it left (`EventAccessRevoked`). A hub message leaves only after the
command's data is committed, so that read never returns the state from before the command.

## Notifications

Every notification is stored, and reaches the user in one of two ways:

- **Live** - the user has an open connection: the server announces the notification over the hub,
  the app reads it, shows it (list and toast), and only then confirms that it received it.
- **Web Push** - the user has no open connection, or the app did not confirm within 5 seconds: the
  browser shows a system notification, also when the app is closed.

The confirmation makes a double notification rare, not impossible: a confirmation that arrives after
the 5 seconds comes together with a push.

Both apps register for Web Push: the dispatcher must hear about a new event, the technician about a
new assignment. The mechanism is shared (`shared/data-access-notifications`); each app supplies what is its own:

- registration of the service worker and its cache rules (`app.config.ts`, `ngsw-config.json`)
- where each kind of notification leads (`notification-target.ts`)

A push click opens `notifications/open?kind=...&eventId=...` inside the app, which redirects to its
own screen for it. The service worker exists only in production builds, so push cannot be tried with
the dev servers; use the Backend's address after `npm run build`. Web Push was tried on a desktop
browser in the Google Cloud deployment (the technician app, with the browser closed); not yet on a
phone or in the dispatcher console.

## Local-first (technician)

The technician app reads and writes a local database, never the network directly:

1. Every screen reads events from IndexedDB (`TechnicianDb`), so it opens without reception.
2. A command (status change, message) is applied to the local copy and added to an **outbox**, in one transaction.
3. The **sync engine** sends the outbox in order when there is reception, each command with an
   `Idempotency-Key`. The Backend stores its answer under that key, so a retry is applied once.
   Then the engine replaces the local events with the server's version, unless the technician made
   a new change meanwhile; then it runs another round first.
4. A command the server refuses (for example the event was transferred meanwhile) is dropped and shown
   to the technician with the reason. A network failure or a server error (5xx) is not a refusal:
   the command stays in the outbox and is sent again.
5. A status change carries the event's **assignment number** as the technician saw it. The number
   grows on every assignment and transfer, so a change written before the event was transferred away
   and back is refused (`assignment_changed`).
6. Signing out erases the local copy. The app first tries to send the outbox; if changes are still
   waiting, it asks the technician before erasing them.

The dispatcher console is online only. Asking for an unassigned event is online only too, because it
needs the dispatcher's answer.

## Commands

```bash
npm run lint               # ESLint, then the check that every comment is in English and Hebrew
npm test                   # client unit tests (Vitest) and server tests (dotnet test)
npx nx run-many -t e2e     # end-to-end tests (Playwright); they start the servers they need
npx nx e2e system-e2e      # only the test of the whole system: real Backend, real Agent, real browser
npm run build              # the two client apps and the server
npm run api:generate       # build the Backend (writes contract/), then regenerate the client's API code
```

Stop the Backend and the Agent before `npm run build` or `npm test`: a running process locks its
files. Stop any running `start:*` server before the end-to-end tests, because the test runner starts
its own on the same ports.

The end-to-end tests are of two kinds:

- **Against the mock** (`dispatcher-web-e2e`, `technician-pwa-e2e`). They include working without
  reception: a status change made offline is kept and reaches the server when reception returns,
  and signing out with waiting changes asks first.
- **Against the real servers** (`system-e2e`, one test). It starts a Backend on
  `https://localhost:5180` and an Agent on `https://localhost:5190`, each on its own database, so it
  does not touch the development data. A report is sent to the Agent like a source sends it; a
  dispatcher and a technician, each in a browser, see it, assign it and work on it without reloading.
