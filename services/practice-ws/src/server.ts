import { createServer, type IncomingMessage, type Server } from "node:http";
import type { Duplex } from "node:stream";
import { WebSocket, WebSocketServer } from "ws";

/**
 * Broadcast relay for the HTML Programmer practicals (ADR-027).
 *
 *   wss://<host>/         plain broadcast: whatever one client sends, every client in the room gets
 *                         (the server from KM-04-S10; see reference/ws-server.js)
 *   wss://<host>/status   the same, plus a {"type":"status","text","online"} message to everyone in
 *                         the room when someone connects or disconnects (PM-04-PS04 step 1)
 *   ?room=<name>          your own room; without it you share the "public" room
 *
 * Plain and status connections never mix, even in a room with the same name.
 * Nothing is stored and message text is never logged. No cookies, no login:
 * browsers do not apply CORS to WebSockets, so any page may connect.
 */

export type Options = {
  /** Largest message, in bytes. ws closes the connection (1009) above it. */
  maxPayloadBytes: number;
  /** Most open connections; more are refused with 503 at the handshake. */
  maxConnections: number;
  /** A ping goes out this often; a client that did not answer the last one is closed. */
  heartbeatMs: number;
  /** One connection may send this many messages in each window; more closes it (1008). */
  maxMessages: number;
  messageWindowMs: number;
};

export const DEFAULT_OPTIONS: Options = {
  maxPayloadBytes: 100 * 1024,
  maxConnections: 200,
  heartbeatMs: 30_000,
  maxMessages: 40,
  messageWindowMs: 10_000,
};

type Mode = "plain" | "status";
type ClientState = { channel: string; mode: Mode; room: string; alive: boolean; windowStart: number; sent: number };

const ROOM_RE = /^[A-Za-z0-9_-]{1,64}$/;
/** Do not pile messages onto a client that is not reading them. */
const MAX_BUFFERED_BYTES = 1024 * 1024;
/** Time to let our last bytes leave before a finished connection is torn down. */
const SETTLE_MS = 200;

const BANNER = [
  "GRIT Hub practice WebSocket relay",
  "",
  "Connect with  new WebSocket('wss://<this host>')  or  new WebSocket('wss://<this host>/status')",
  "Add ?room=my-made-up-word for your own room.",
  "",
  "NEVER send real personal data here. Use made-up names and numbers.",
  "Messages are passed on to everyone in your room and are not stored.",
  "",
].join("\n");

export type PracticeWs = {
  server: Server;
  wss: WebSocketServer;
  /** Open connections right now. */
  connections: () => number;
  close: () => Promise<void>;
};

function refuse(socket: Duplex, status: string): void {
  socket.write(`HTTP/1.1 ${status}\r\nConnection: close\r\nContent-Length: 0\r\n\r\n`);
  socket.destroy();
}

export function createPracticeWs(overrides: Partial<Options> = {}): PracticeWs {
  const opts: Options = { ...DEFAULT_OPTIONS, ...overrides };
  const started = Date.now();
  const clients = new Map<WebSocket, ClientState>();
  const wss = new WebSocketServer({ noServer: true, maxPayload: opts.maxPayloadBytes, perMessageDeflate: false });

  const server = createServer((req, res) => {
    const path = new URL(req.url ?? "/", "http://localhost").pathname.replace(/\/+$/, "") || "/";
    const send = (status: number, type: string, body: string) => {
      res.writeHead(status, { "Content-Type": type, "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" });
      res.end(body);
    };
    if (path === "/health" && (req.method === "GET" || req.method === "HEAD")) {
      return send(200, "application/json", JSON.stringify({ status: "ok", connections: clients.size, uptimeSeconds: Math.round((Date.now() - started) / 1000) }));
    }
    if (path === "/" && (req.method === "GET" || req.method === "HEAD")) return send(200, "text/plain; charset=utf-8", BANNER);
    send(404, "application/json", JSON.stringify({ error: "Not found. Connect with a WebSocket to / or /status." }));
  });

  function inChannel(channel: string): WebSocket[] {
    return [...clients].filter(([, s]) => s.channel === channel).map(([ws]) => ws);
  }

  function broadcast(channel: string, text: string): void {
    for (const ws of inChannel(channel)) {
      if (ws.readyState === WebSocket.OPEN && ws.bufferedAmount < MAX_BUFFERED_BYTES) ws.send(text);
    }
  }

  function status(channel: string, text: string): void {
    broadcast(channel, JSON.stringify({ type: "status", text, online: inChannel(channel).length }));
  }

  function accept(req: IncomingMessage, socket: Duplex, head: Buffer): void {
    const url = new URL(req.url ?? "/", "http://localhost");
    const path = url.pathname.replace(/\/+$/, "") || "/";
    if (path !== "/" && path !== "/status") return refuse(socket, "404 Not Found");
    const room = url.searchParams.get("room") || "public";
    if (!ROOM_RE.test(room)) return refuse(socket, "400 Bad Request");
    if (clients.size >= opts.maxConnections) return refuse(socket, "503 Service Unavailable");

    const mode: Mode = path === "/status" ? "status" : "plain";
    wss.handleUpgrade(req, socket, head, (ws) => {
      const state: ClientState = { channel: `${mode}:${room}`, mode, room, alive: true, windowStart: Date.now(), sent: 0 };
      clients.set(ws, state);
      if (mode === "status") status(state.channel, "Someone connected");

      // Behind a proxy (Render) the other side of the TCP connection can linger
      // for ten seconds or more after a clean close, and ws waits for it before
      // it says "close". Once our side has sent everything (the close handshake
      // is done) there is nothing left to wait for, so finish it off. That is
      // what makes "Someone disconnected" arrive straight away.
      socket.once("finish", () => setTimeout(() => ws.terminate(), SETTLE_MS).unref());
      ws.on("pong", () => { state.alive = true; });
      ws.on("error", () => ws.terminate());
      ws.on("message", (data, isBinary) => {
        if (isBinary) return ws.close(1003, "Text messages only");
        const now = Date.now();
        if (now - state.windowStart >= opts.messageWindowMs) { state.windowStart = now; state.sent = 0; }
        if (++state.sent > opts.maxMessages) return ws.close(1008, "Too many messages");
        broadcast(state.channel, data.toString());
      });
      ws.on("close", () => {
        clients.delete(ws);
        if (mode === "status") status(state.channel, "Someone disconnected");
      });
    });
  }
  server.on("upgrade", accept);

  // Heartbeat: a client that has not answered the previous ping is gone.
  const beat = setInterval(() => {
    for (const [ws, state] of clients) {
      if (!state.alive) { ws.terminate(); continue; }
      state.alive = false;
      ws.ping();
    }
  }, opts.heartbeatMs);

  return {
    server,
    wss,
    connections: () => clients.size,
    close: () =>
      new Promise<void>((resolve) => {
        clearInterval(beat);
        for (const ws of clients.keys()) ws.close(1001, "Server restarting");
        wss.close(() => server.close(() => resolve()));
        server.closeAllConnections();
      }),
  };
}
