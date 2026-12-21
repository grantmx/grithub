# practice-ws: WebSocket practice relay

A tiny broadcast server for the HTML Programmer practicals (SP-230372), for the live-message practicals (KM-04-S10 and PM-04-PS04). Decision record: ADR-027 in [docs/lms/decisions.md](../../docs/lms/decisions.md).

It is **not** part of the LMS and not deployed by Vercel. It needs a host that can keep a Node process (and its open connections) running; the plan is Render's free web service (below). **Nothing has been deployed.**

## Why it is separate

The LMS (`apps/lms`) and the site (`apps/web`) run on Vercel serverless functions. A function lives for one request, so it cannot hold a WebSocket open. Nothing else in this repo runs as a long-lived Node process, so this service needs its own host. (Next.js route handlers cannot do WebSockets on that hosting, and this does not pretend otherwise.)

## What learners get

Learners connect with `wss://<host>` (the browser says `ws://` for plain HTTP and `wss://` for TLS):

| Address | Behaviour |
| --- | --- |
| `wss://<host>/` | Plain broadcast: a message from one client goes to every client in the room, sender included. This is the server from KM-04-S10. |
| `wss://<host>/status` | The same, and everyone in the room also gets `{"type":"status","text":"Someone connected"|"Someone disconnected","online":N}` when someone joins or leaves. This is the PM-04-PS04 step 1 server. |
| `?room=<name>` on either | Your own room (letters, numbers, `-`, `_`, up to 64). Without it you share the `public` room. Plain and status connections never mix. |
| `GET https://<host>/health` | `{"status":"ok","connections":N,"uptimeSeconds":N}` for host health checks. |
| `GET https://<host>/` | A plain-text banner with the personal-data warning. |

```js
const ws = new WebSocket("wss://<host>/?room=my-made-up-word");
ws.onmessage = (e) => console.log(e.data);
ws.onopen = () => ws.send(JSON.stringify({ type: "order-ready", number: 42 }));
```

If PM-04-PS04 asks learners to *write* the status server themselves, point them at `/` and keep `/status` for the facilitator's reference answer.

## Limits

| Limit | Value |
| --- | --- |
| Message size | 100 KB; a bigger message closes that connection (code 1009) |
| Open connections | 200; the 201st is refused at the handshake with HTTP 503 |
| Dead connections | a ping every 30 s; a client that missed the last one is closed |
| Messages per connection | 40 per 10 s; more closes it (1008). An addition to the brief, so one loop cannot flood a room. |
| Message type | text only; binary closes the connection (1003) |

Nothing is stored. Message text, room names and addresses are never logged. There are no cookies and no login, and browsers do not apply CORS to WebSockets, so a page from any origin can connect. Learners must never send real personal data.

## Run it

```bash
cd services/practice-ws
npm install
npm test               # 14 tests, no network needed
npm run dev            # http://localhost:8080 , ws://localhost:8080
PORT=9000 npm run dev  # another port
npm run build && npm start
```

The service reads one environment variable, `PORT` (default 8080). It is a standalone package with its own `package-lock.json`; it is not a Yarn workspace, so the root `yarn test` does not run it.

## Deploy for free on Render (you do this; the repo deploys nothing)

Chosen because it is free, runs this folder's `Dockerfile` as it is, and supports WebSockets. **TLS is Render's job**: the container speaks plain `ws` on `$PORT` and Render's edge gives you `wss://` on `https://<name>.onrender.com` with a managed certificate. Learners cannot use `ws://` from a GitHub Pages (HTTPS) page, so check `wss://` at the end.

1. Sign up at [render.com](https://render.com) (check at sign-up whether a card is asked for; Render's terms change).
2. **New > Web Service**, connect the GitHub repo, and pick the branch to deploy (`main` once this is merged).
3. Settings:
   - **Name**: for example `grit-practice-ws` (it becomes the address; it must be free).
   - **Root Directory**: `services/practice-ws`
   - **Runtime / Language**: Docker (it finds `Dockerfile` in the root directory)
   - **Instance Type**: Free
   - **Health Check Path**: `/health`
   - No environment variables are needed (Render supplies `PORT`).
4. **Create Web Service**. The first build takes a few minutes. Then check it (last section) and hand learners `wss://<name>.onrender.com`.
5. Optional: tick **Auto-Deploy** so merges to the branch redeploy it.

### What "free" means here

- A free service **goes to sleep after 15 minutes without traffic**; a WebSocket that is still sending messages counts as traffic, an idle open connection does not. Waking it takes **about a minute**, and a connection attempt during that minute fails.
- So **before a class, the facilitator opens `https://<name>.onrender.com/health` in a browser** a couple of minutes ahead, and waits for `{"status":"ok"...}`. After that it stays awake while learners are chatting.
- Render gives each workspace 750 free instance hours a month, which is more than enough for lessons (a sleeping service uses none).
- Free instances are small (512 MB, a fraction of a CPU). The 200-connection cap is the same, but a very busy class will feel it.
- Free plans change. If Render changes or removes it, this Dockerfile runs unchanged on Railway (Root Directory `services/practice-ws`, then Settings > Networking > Generate Domain), Fly.io or any host that runs a container, though those are not free today. A paid Render instance removes the sleep.

### Known behaviour behind Render's proxy: disconnects are noticed late

Measured on the live service (2026-12-21): when a client closes its connection, the client side finishes in a fraction of a second, but **Render's proxy only tells our server about it roughly 10 seconds later**. An abrupt drop (Wi-Fi gone, no close frame) is noticed later still, after the heartbeat (up to about a minute). Locally, with no proxy, it is instant.

What learners see on `/status`: "Someone connected" is immediate, but "Someone disconnected" and the `online` count lag by about 10 seconds. Ordinary messages are not affected (an `order-ready` message arrives in under a second). Tell the facilitator before PM-04-PS04 so a late "disconnected" is not mistaken for a bug in a learner's code. Nothing in this service can notice a disconnect before the proxy reports it (an attempt to tear connections down earlier was tried and reverted, 39179e1 and its revert). A host whose proxy passes closes straight through would remove the lag.

### After deploying

```bash
curl https://<name>.onrender.com/health
npx wscat -c "wss://<name>.onrender.com/?room=check"     # type a line: it comes back to you
```

Then give learners `wss://<name>.onrender.com` and the personal-data warning (docs/practice-endpoint-handout.md).

## Files

`src/server.ts` (the relay: `createPracticeWs()`), `src/main.ts` (reads `PORT`, starts it, closes cleanly on SIGTERM), `test/server.test.ts`, `Dockerfile`.
