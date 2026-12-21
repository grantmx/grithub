import type { AddressInfo } from "node:net";
import { afterEach, describe, expect, it } from "vitest";
import { WebSocket } from "ws";
import { createPracticeWs, DEFAULT_OPTIONS, type Options, type PracticeWs } from "../src/server.js";

let relay: PracticeWs | undefined;
const open: WebSocket[] = [];

afterEach(async () => {
  for (const ws of open.splice(0)) ws.terminate();
  await relay?.close();
  relay = undefined;
});

async function start(over: Partial<Options> = {}): Promise<string> {
  relay = createPracticeWs(over);
  await new Promise<void>((r) => relay!.server.listen(0, "127.0.0.1", r));
  return `127.0.0.1:${(relay.server.address() as AddressInfo).port}`;
}

type Client = { ws: WebSocket; got: string[]; next: () => Promise<string>; closed: Promise<{ code: number; reason: string }> };

async function connect(host: string, path = "/", wsOpts: ConstructorParameters<typeof WebSocket>[2] = {}): Promise<Client> {
  const ws = new WebSocket(`ws://${host}${path}`, wsOpts);
  open.push(ws);
  const got: string[] = [];
  const waiting: Array<(m: string) => void> = [];
  ws.on("message", (d) => {
    const text = d.toString();
    const w = waiting.shift();
    if (w) w(text);
    else got.push(text);
  });
  const closed = new Promise<{ code: number; reason: string }>((r) => ws.on("close", (code, reason) => r({ code, reason: reason.toString() })));
  await new Promise<void>((resolve, reject) => {
    ws.once("open", () => resolve());
    ws.once("error", reject);
    ws.once("unexpected-response", (_req, res) => reject(new Error(`HTTP ${res.statusCode}`)));
  });
  const next = () => (got.length ? Promise.resolve(got.shift()!) : new Promise<string>((r, rej) => {
    waiting.push(r);
    setTimeout(() => rej(new Error("no message arrived")), 2000);
  }));
  return { ws, got, next, closed };
}

const quiet = (ms = 150) => new Promise((r) => setTimeout(r, ms));

describe("practice WebSocket relay: broadcast", () => {
  it("passes a message from one client to the other, and back to the sender (KM-04-S10)", async () => {
    const host = await start();
    const a = await connect(host);
    const b = await connect(host);
    const msg = JSON.stringify({ type: "order-ready", number: 42 });
    a.ws.send(msg);
    expect(await b.next()).toBe(msg);
    expect(JSON.parse(await a.next())).toEqual({ type: "order-ready", number: 42 });
  });

  it("keeps rooms apart; no room means the shared public room", async () => {
    const host = await start();
    const sam1 = await connect(host, "/?room=sam");
    const sam2 = await connect(host, "/?room=sam");
    const pat = await connect(host, "/?room=pat");
    const pub = await connect(host);
    sam1.ws.send("hello sam");
    expect(await sam2.next()).toBe("hello sam");
    await quiet();
    expect(pat.got).toEqual([]);
    expect(pub.got).toEqual([]);
  });

  it("does not store messages: a late joiner sees nothing from before", async () => {
    const host = await start();
    const a = await connect(host);
    a.ws.send("early");
    await a.next();
    const late = await connect(host);
    await quiet();
    expect(late.got).toEqual([]);
  });

  it("refuses binary messages (1003)", async () => {
    const host = await start();
    const a = await connect(host);
    a.ws.send(Buffer.from([1, 2, 3]));
    expect((await a.closed).code).toBe(1003);
  });
});

describe("practice WebSocket relay: status messages (PM-04-PS04 step 1)", () => {
  it("tells the room when someone connects and disconnects, with the number online", async () => {
    const host = await start();
    const a = await connect(host, "/status");
    expect(JSON.parse(await a.next())).toEqual({ type: "status", text: "Someone connected", online: 1 });
    const b = await connect(host, "/status");
    expect(JSON.parse(await a.next())).toEqual({ type: "status", text: "Someone connected", online: 2 });
    expect(JSON.parse(await b.next())).toEqual({ type: "status", text: "Someone connected", online: 2 });
    b.ws.close();
    expect(JSON.parse(await a.next())).toEqual({ type: "status", text: "Someone disconnected", online: 1 });
  });

  it("also relays ordinary messages, and counts only its own room", async () => {
    const host = await start();
    const a = await connect(host, "/status?room=r1");
    const b = await connect(host, "/status?room=r1");
    await a.next(); await a.next(); await b.next();
    const other = await connect(host, "/status?room=r2");
    expect(JSON.parse(await other.next()).online).toBe(1);
    a.ws.send('{"type":"order-ready","number":42}');
    expect(await b.next()).toBe('{"type":"order-ready","number":42}');
    await quiet();
    expect(other.got).toEqual([]);
  });

  it("never mixes plain and status connections, even in a room with the same name", async () => {
    const host = await start();
    const plain = await connect(host, "/?room=same");
    const withStatus = await connect(host, "/status?room=same");
    await withStatus.next();
    plain.ws.send("from plain");
    expect(await plain.next()).toBe("from plain");
    await quiet();
    expect(withStatus.got).toEqual([]);
  });
});

describe("practice WebSocket relay: limits and housekeeping", () => {
  it("has a health route and a banner with the personal-data warning", async () => {
    const host = await start();
    await connect(host);
    const health = await fetch(`http://${host}/health`);
    expect(health.status).toBe(200);
    expect(await health.json()).toMatchObject({ status: "ok", connections: 1 });
    const banner = await (await fetch(`http://${host}/`)).text();
    expect(banner).toMatch(/NEVER send real personal data/);
    expect((await fetch(`http://${host}/nothing`)).status).toBe(404);
  });

  it("allows 100 KB and closes a connection that sends more (1009)", async () => {
    expect(DEFAULT_OPTIONS.maxPayloadBytes).toBe(100 * 1024);
    const host = await start();
    const a = await connect(host);
    const b = await connect(host);
    a.ws.send("x".repeat(100 * 1024));
    expect((await b.next()).length).toBe(100 * 1024);
    a.ws.send("x".repeat(100 * 1024 + 1));
    expect((await a.closed).code).toBe(1009);
  });

  it("caps connections at 200 by default, and refuses the extra one at the handshake (503)", async () => {
    expect(DEFAULT_OPTIONS.maxConnections).toBe(200);
    const host = await start({ maxConnections: 3 });
    await connect(host); await connect(host); const third = await connect(host);
    await expect(connect(host)).rejects.toThrow("HTTP 503");
    third.ws.close();
    await third.closed;
    await quiet();
    await expect(connect(host)).resolves.toBeDefined();
  });

  it("really holds 200 connections and refuses the 201st", async () => {
    const host = await start();
    const batch = await Promise.all(Array.from({ length: 200 }, () => connect(host)));
    expect(relay!.connections()).toBe(200);
    await expect(connect(host)).rejects.toThrow("HTTP 503");
    expect(batch).toHaveLength(200);
  });

  it("closes connections that stop answering pings, and keeps healthy ones", async () => {
    const host = await start({ heartbeatMs: 60 });
    const healthy = await connect(host);
    const dead = await connect(host, "/", { autoPong: false });
    await dead.closed;
    expect(healthy.ws.readyState).toBe(WebSocket.OPEN);
    expect(relay!.connections()).toBe(1);
  });

  it("notices a disconnect straight away even when the other side's TCP connection lingers (behind a proxy)", async () => {
    const host = await start();
    const a = await connect(host, "/status");
    await a.next();
    const b = await connect(host, "/status");
    await a.next(); await b.next();
    // Like a slow proxy: the client finishes the close handshake but never closes TCP.
    const raw = (b.ws as unknown as { _socket: { end: () => void; destroy: () => void } })._socket;
    raw.end = () => undefined;
    raw.destroy = () => undefined;
    b.ws.close();
    const started = Date.now();
    expect(JSON.parse(await a.next())).toEqual({ type: "status", text: "Someone disconnected", online: 1 });
    expect(Date.now() - started).toBeLessThan(1500);
    expect(relay!.connections()).toBe(1);
  });

  it("closes a connection that floods messages (1008)", async () => {
    const host = await start({ maxMessages: 5, messageWindowMs: 5000 });
    const a = await connect(host);
    for (let i = 0; i < 8; i++) a.ws.send(`m${i}`);
    expect((await a.closed).code).toBe(1008);
  });

  it("refuses a bad room name (400) and a bad path (404)", async () => {
    const host = await start();
    await expect(connect(host, "/?room=has%20space")).rejects.toThrow("HTTP 400");
    await expect(connect(host, "/other")).rejects.toThrow("HTTP 404");
  });
});
