import { createServer } from "node:http";
import { WebSocket, WebSocketServer } from "ws";
export const DEFAULT_OPTIONS = {
    maxPayloadBytes: 100 * 1024,
    maxConnections: 200,
    heartbeatMs: 30_000,
    maxMessages: 40,
    messageWindowMs: 10_000,
};
const ROOM_RE = /^[A-Za-z0-9_-]{1,64}$/;
/** Do not pile messages onto a client that is not reading them. */
const MAX_BUFFERED_BYTES = 1024 * 1024;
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
function refuse(socket, status) {
    socket.write(`HTTP/1.1 ${status}\r\nConnection: close\r\nContent-Length: 0\r\n\r\n`);
    socket.destroy();
}
export function createPracticeWs(overrides = {}) {
    const opts = { ...DEFAULT_OPTIONS, ...overrides };
    const started = Date.now();
    const clients = new Map();
    const wss = new WebSocketServer({ noServer: true, maxPayload: opts.maxPayloadBytes, perMessageDeflate: false });
    const server = createServer((req, res) => {
        const path = new URL(req.url ?? "/", "http://localhost").pathname.replace(/\/+$/, "") || "/";
        const send = (status, type, body) => {
            res.writeHead(status, { "Content-Type": type, "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" });
            res.end(body);
        };
        if (path === "/health" && (req.method === "GET" || req.method === "HEAD")) {
            return send(200, "application/json", JSON.stringify({ status: "ok", connections: clients.size, uptimeSeconds: Math.round((Date.now() - started) / 1000) }));
        }
        if (path === "/" && (req.method === "GET" || req.method === "HEAD"))
            return send(200, "text/plain; charset=utf-8", BANNER);
        send(404, "application/json", JSON.stringify({ error: "Not found. Connect with a WebSocket to / or /status." }));
    });
    function inChannel(channel) {
        return [...clients].filter(([, s]) => s.channel === channel).map(([ws]) => ws);
    }
    function broadcast(channel, text) {
        for (const ws of inChannel(channel)) {
            if (ws.readyState === WebSocket.OPEN && ws.bufferedAmount < MAX_BUFFERED_BYTES)
                ws.send(text);
        }
    }
    function status(channel, text) {
        broadcast(channel, JSON.stringify({ type: "status", text, online: inChannel(channel).length }));
    }
    function accept(req, socket, head) {
        const url = new URL(req.url ?? "/", "http://localhost");
        const path = url.pathname.replace(/\/+$/, "") || "/";
        if (path !== "/" && path !== "/status")
            return refuse(socket, "404 Not Found");
        const room = url.searchParams.get("room") || "public";
        if (!ROOM_RE.test(room))
            return refuse(socket, "400 Bad Request");
        if (clients.size >= opts.maxConnections)
            return refuse(socket, "503 Service Unavailable");
        const mode = path === "/status" ? "status" : "plain";
        wss.handleUpgrade(req, socket, head, (ws) => {
            const state = { channel: `${mode}:${room}`, mode, room, alive: true, windowStart: Date.now(), sent: 0 };
            clients.set(ws, state);
            if (mode === "status")
                status(state.channel, "Someone connected");
            ws.on("pong", () => { state.alive = true; });
            ws.on("error", () => ws.terminate());
            ws.on("message", (data, isBinary) => {
                if (isBinary)
                    return ws.close(1003, "Text messages only");
                const now = Date.now();
                if (now - state.windowStart >= opts.messageWindowMs) {
                    state.windowStart = now;
                    state.sent = 0;
                }
                if (++state.sent > opts.maxMessages)
                    return ws.close(1008, "Too many messages");
                broadcast(state.channel, data.toString());
            });
            ws.on("close", () => {
                clients.delete(ws);
                if (mode === "status")
                    status(state.channel, "Someone disconnected");
            });
        });
    }
    server.on("upgrade", accept);
    // Heartbeat: a client that has not answered the previous ping is gone.
    const beat = setInterval(() => {
        for (const [ws, state] of clients) {
            if (!state.alive) {
                ws.terminate();
                continue;
            }
            state.alive = false;
            ws.ping();
        }
    }, opts.heartbeatMs);
    return {
        server,
        wss,
        connections: () => clients.size,
        close: () => new Promise((resolve) => {
            clearInterval(beat);
            for (const ws of clients.keys())
                ws.close(1001, "Server restarting");
            wss.close(() => server.close(() => resolve()));
            server.closeAllConnections();
        }),
    };
}
