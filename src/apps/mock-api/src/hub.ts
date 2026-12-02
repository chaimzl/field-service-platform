import type { Express } from 'express';
import type { Server } from 'node:http';
import { randomUUID } from 'node:crypto';
import { WebSocket, WebSocketServer } from 'ws';
import { CLIENT_PREFIXES, userFromCookies } from './auth';
import type { MockUser } from './state';

/**
 * A minimal SignalR hub, enough for the official @microsoft/signalr client to connect:
 * negotiate over HTTP, then a WebSocket that speaks the JSON hub protocol.
 * It only sends server-to-client invocations, which is all the contract defines.
 * The user is identified by the session cookie, and each client connects under its own prefix.
 * The real server uses ASP.NET Core SignalR; the client code is the same for both.
 *
 * עברית: Hub מינימלי של SignalR, מספיק כדי שהלקוח הרשמי @microsoft/signalr יתחבר:
 * negotiate ב-HTTP, ואז WebSocket שמדבר את פרוטוקול ה-JSON של ה-hub.
 * הוא שולח רק קריאות מהשרת ללקוח, וזה כל מה שהחוזה מגדיר.
 * המשתמש מזוהה לפי ה-cookie של הסשן, וכל לקוח מתחבר תחת הקידומת שלו.
 * השרת האמיתי משתמש ב-ASP.NET Core SignalR; קוד הלקוח זהה לשניהם.
 */
const HUB_PATH = '/hubs/events';
const RECORD_SEPARATOR = '\u001e';
const PING_INTERVAL_MS = 10_000;

const frame = (message: unknown) => JSON.stringify(message) + RECORD_SEPARATOR;

interface HubClient {
  socket: WebSocket;
  user: MockUser;
}

const clients = new Set<HubClient>();
const presenceListeners: Array<(user: MockUser, online: boolean) => void> = [];

export function onPresenceChange(listener: (user: MockUser, online: boolean) => void): void {
  presenceListeners.push(listener);
}

export const isConnected = (userId: string) => [...clients].some((c) => c.user.id === userId);

export function sendToUsers(userIds: string[], method: string, payload: unknown): void {
  const message = frame({ type: 1, target: method, arguments: [payload] });
  for (const client of clients) {
    if (userIds.includes(client.user.id)) client.socket.send(message);
  }
}

export function attachHub(app: Express, server: Server): void {
  const hubPaths = CLIENT_PREFIXES.map((prefix) => prefix + HUB_PATH);

  app.post(
    hubPaths.map((path) => `${path}/negotiate`),
    (_req, res) => {
      const connectionId = randomUUID();
      res.send({
        negotiateVersion: 1,
        connectionId,
        connectionToken: connectionId,
        availableTransports: [{ transport: 'WebSockets', transferFormats: ['Text'] }],
      });
    },
  );

  const sockets = new WebSocketServer({ noServer: true });

  server.on('upgrade', (request, rawSocket, head) => {
    const url = new URL(request.url ?? '', 'http://localhost');
    const user = hubPaths.includes(url.pathname) ? userFromCookies(request.headers.cookie) : null;
    if (!user) {
      rawSocket.destroy();
      return;
    }
    sockets.handleUpgrade(request, rawSocket, head, (socket) => accept(socket, user));
  });

  setInterval(() => {
    for (const client of clients) client.socket.send(frame({ type: 6 }));
  }, PING_INTERVAL_MS);
}

function accept(socket: WebSocket, user: MockUser): void {
  const client: HubClient = { socket, user };
  let handshakeDone = false;

  socket.on('message', () => {
    // The first frame is the protocol handshake; everything after it (pings) needs no reply.
    // עברית: ה-frame הראשון הוא לחיצת היד של הפרוטוקול; כל מה שבא אחריו (pings) לא דורש תשובה.
    if (handshakeDone) return;
    handshakeDone = true;
    socket.send(frame({}));

    const wasOnline = isConnected(user.id);
    clients.add(client);
    if (!wasOnline) presenceListeners.forEach((notify) => notify(user, true));
  });

  socket.on('close', () => {
    clients.delete(client);
    if (!isConnected(user.id)) presenceListeners.forEach((notify) => notify(user, false));
  });
}
