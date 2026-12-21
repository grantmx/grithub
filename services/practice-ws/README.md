# practice-ws: WebSocket practice relay

A tiny broadcast server for the HTML Programmer practicals (SP-230372), for the live-message practicals (KM-04-S10 and PM-04-PS04). Decision record: ADR-027 in [docs/lms/decisions.md](../../docs/lms/decisions.md).

It is **not** part of the LMS and not deployed by Vercel. It needs a host that can keep a Node process (and its open connections) running. **Nothing has been deployed.**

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

## Deploy (you do this; the repo deploys nothing)

Any host that runs a Docker container or a Node process and gives you an HTTPS address works. **TLS is the host's job**: the container speaks plain `ws` on `$PORT` and the host's edge gives you `wss://` on its own domain with a managed certificate. Learners cannot use `ws://` from a GitHub Pages (HTTPS) page, so check `wss://` after deploying (last step below).

### Fly.io (config included: `fly.toml`)

1. Install `flyctl`, then `fly auth login`.
2. `cd services/practice-ws`
3. Edit `app` in `fly.toml` (it must be unique on Fly). `primary_region = "jnb"` is Johannesburg; confirm with `fly platform regions`.
4. `fly launch --no-deploy --copy-config` (accept the existing config, no database, no extra services).
5. `fly deploy`. Fly builds the `Dockerfile` and gives you `https://<app>.fly.dev`.
6. `fly status` and `curl https://<app>.fly.dev/health`.
7. With `min_machines_running = 0` the machine stops when nobody is connected and wakes on the next connection (a second or two). Set it to `1` (`fly scale count 1` and edit `fly.toml`) on class days.
8. A custom domain such as `ws.<your domain>`: `fly certs add ws.<your domain>`, then add the DNS record Fly shows you.

### Render

New, Web Service, connect the repo, **Root Directory** `services/practice-ws`, **Runtime** Docker, **Health Check Path** `/health`. Render supplies `PORT` and a `https://<name>.onrender.com` address with TLS. Free instances sleep when idle and take a while to wake; use a paid instance for class days.

### Railway

New project, Deploy from GitHub repo, set **Root Directory** to `services/practice-ws` (it builds the `Dockerfile`), then Settings, Networking, **Generate Domain**. Railway supplies `PORT` and TLS.

### After any deploy

```bash
curl https://<host>/health
npx wscat -c "wss://<host>/?room=check"     # type a line: it comes back to you
```

Then hand learners `wss://<host>` and the personal-data warning (docs/practice-endpoint-handout.md).

## Files

`src/server.ts` (the relay: `createPracticeWs()`), `src/main.ts` (reads `PORT`, starts it, closes cleanly on SIGTERM), `test/server.test.ts`, `Dockerfile`, `fly.toml`.
