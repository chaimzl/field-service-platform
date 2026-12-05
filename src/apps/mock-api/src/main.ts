import express from 'express';
import { createServer } from 'node:http';
import { CLIENT_PREFIXES } from './auth';
import { sendToUsers, attachHub, onPresenceChange } from './hub';
import { problemHandler } from './problem';
import { api } from './routes';
import { mockControls, startSimulator } from './simulator';
import { dispatchers, state } from './state';

/**
 * Mock of the Field Event Management server, for developing and testing the clients.
 * It implements the API of contract/openapi.json (written by the Backend) in memory: REST under /api, SignalR hub under /hubs/events,
 * both also under the prefix of each client (/dispatcher, /technician), as the real server serves them.
 * State resets on every restart.
 *
 * עברית: שרת דמה (mock) של שרת ניהול אירועי השטח, לפיתוח ולבדיקה של הלקוחות.
 * הוא מממש בזיכרון את ה-API של contract/openapi.json (שה-Backend כותב): REST תחת /api, ו-hub של SignalR תחת /hubs/events,
 * שניהם גם תחת הקידומת של כל לקוח (/dispatcher, /technician), כפי שהשרת האמיתי מגיש אותם.
 * המצב מתאפס בכל הפעלה מחדש.
 */
const PORT = Number(process.env['PORT'] ?? 3000);
const NEW_EVENT_EVERY_MS = Number(process.env['MOCK_EVENT_INTERVAL_MS'] ?? 90_000);

const app = express();
app.use(express.json());
app.get('/health', (_req, res) => void res.send({ status: 'ok' }));
app.use(
  CLIENT_PREFIXES.map((prefix) => `${prefix}/api`),
  api,
);
app.use('/mock', mockControls);
app.use(problemHandler);

const server = createServer(app);
attachHub(app, server);

// Tell the dispatchers when a technician connects or disconnects.
// עברית: מודיע לסדרנים כשטכנאי מתחבר או מתנתק.
onPresenceChange((user, online) => {
  if (user.role !== 'technician') return;

  if (online) state.simulatedOnline.delete(user.id);
  else state.lastSeenAt[user.id] = new Date().toISOString();

  sendToUsers(
    dispatchers().map((d) => d.id),
    'TechnicianPresenceChanged',
    { technicianId: user.id, online, lastSeenAt: state.lastSeenAt[user.id] ?? null },
  );
});

if (NEW_EVENT_EVERY_MS > 0) startSimulator(NEW_EVENT_EVERY_MS);

server.listen(PORT, () => {
  console.log(`Mock API listening on http://localhost:${PORT}`);
});
