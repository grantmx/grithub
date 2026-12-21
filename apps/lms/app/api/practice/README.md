# Practice endpoint (`/api/practice`)

A public practice API for learners on the HTML Programmer skills programme (SP-230372). It stands in for httpbin.org and "the facilitator's test API" in their practical briefs. Learners call it with `fetch()` or a `<form>` from pages they build, first from `http://localhost:5500`, later from GitHub Pages.

Decision record: ADR-027 in [docs/lms/decisions.md](../../../../../docs/lms/decisions.md). Learner handout: [docs/practice-endpoint-handout.md](../../../../../docs/practice-endpoint-handout.md). Live WebSockets are a separate service: [services/practice-ws](../../../../../services/practice-ws/README.md).

## Switch it on and off

| Variable | Needed | What it does |
| --- | --- | --- |
| `PRACTICE_ENDPOINT_ENABLED` | to turn it on | Must be exactly `true`. Anything else, or unset, and every route answers **503** `{ "error": "The practice endpoint is switched off right now..." }`. It ships **off**. |
| `PRACTICE_DATABASE_URL` | to save to `/<name>` | Connection string of the **separate practice database** (below). Never the LMS `DATABASE_URL`. Without it the echo routes, `/slow`, `/fail` and the banner still work (rate-limited in memory) and saving answers 503. |
| `PRACTICE_RATE_LIMIT_PER_MINUTE` | optional | Requests per minute per IP address. Default `60`. Raise it if a whole class shares one network (they all count as one address). |
| `PRACTICE_IP_HASH_SECRET` | optional | Any random string. Keys the hash of each IP address in the rate-limit table. Without it a fixed label is used. IP addresses are never stored raw either way. |

**To switch it off** (abuse, an incident, end of the course): in Vercel, set `PRACTICE_ENDPOINT_ENABLED` to `false` (or delete it) for the Production environment and redeploy. Env changes only apply to new deployments. Switched off, no route touches any database. Preflight (`OPTIONS`) requests still get their 204, on purpose: a page then reads the 503 message instead of an unexplained "CORS error". Saved items simply expire; the daily purge keeps running.

All four are registered in `apps/lms/turbo.json` and `apps/lms/.env.example`.

## Routes

All under `/api/practice`, no trailing slash. Every response, errors and preflights included, has `Access-Control-Allow-Origin: *`, allows `GET, POST, PUT, PATCH, DELETE, OPTIONS` and the headers `Content-Type` and `X-Practice-Key`, and never allows credentials or cookies.

| Route | Behaviour |
| --- | --- |
| `GET /api/practice` | Plain-text banner: the personal-data warning and this list of routes. |
| `POST /post` | Echoes what was sent as JSON: `method`, `url`, `args`, `headers` (content-type, content-length, user-agent, origin, accept only), `form`, `files`, `json`, `data`. Reads `application/json`, `application/x-www-form-urlencoded` and `multipart/form-data`. Files: only `filename`, `contentType`, `bytes`; contents are never stored or returned. Invalid JSON with a JSON content type is 400. |
| `GET /get?a=1&a=2` | Echoes the query string as `args`. A repeated key becomes an array. |
| `POST /<name>` | Saves a JSON object. Needs `Content-Type: application/json` (else **415**). Answers **201** `{ id, ...body }`. The server picks `id` (1, 2, 3 ...); an `id` in the body is ignored. |
| `GET /<name>` | The saved items, oldest first. |
| `GET /<name>/<id>` | One item, or 404. |
| `GET /slow?ms=2000` | Answers `{ ok: true, waitedMs }` after the delay. Default 2000, capped at 10 000. |
| `GET /fail` | Always 500 `{ "error": "Something went wrong on the server" }`. |
| anything else | 404 `{ "error": ... }`. Known path, wrong method: 405 with an `Allow` header. |

Collection names match `[a-z0-9-]{1,64}`. `post`, `get`, `slow` and `fail` are routes, not collections.

## Learner key (own space)

Collections are namespaced by a learner key: `?key=my-made-up-word` or the header `X-Practice-Key`. Letters, numbers, `-` and `_`, up to 64 characters; anything else is 400. No key means the shared `public` space. The key is **not a password**: anyone who knows it can read and add to that space. Learners are told to pick a made-up word and never their name.

## Limits and storage

| Limit | Value | Over it |
| --- | --- | --- |
| Request body | 1 MB (checked by `Content-Length` and while streaming) | 413 |
| Saved item (collections only) | 16 KB of JSON | 413 |
| Items per collection | 100; the oldest are dropped | n/a |
| Lifetime | 24 hours from saving | hidden at once, deleted by the next save in that collection and by the daily purge |
| Whole practice table | 20 000 rows | 503 "practice space is full" until rows expire |
| Requests | `PRACTICE_RATE_LIMIT_PER_MINUTE` per IP (default 60), fixed one-minute window, counted in the practice database (in memory per instance if that is unreachable) | 429 with `Retry-After` and a clear message |
| `/slow` | 10 000 ms | capped |

The 16 KB item cap and the 20 000-row cap are additions to the brief, so a learner's loop cannot fill the practice database (20 000 x 16 KB is at most about 320 MB, inside a free Neon project's 1 GB).

## The practice database (separate from the LMS)

Collections and rate-limit counters live in their **own Postgres database**, reached only through `PRACTICE_DATABASE_URL`. The practice code never opens the LMS connection (`getDb`), and the LMS migrations do not create these tables. The tables (`practice_items`, `practice_rate_buckets`) are defined in `lib/server/practiceSchema.ts`; they have no `tenant_id` because the database holds no LMS data.

Set it up once, for free:

1. Create a new project at [neon.com](https://neon.com) on the Free plan (a different project from the LMS one), in the region closest to the Vercel functions. Copy its connection string (the pooled one is fine).
2. Create the tables: `PRACTICE_DATABASE_URL='<connection string>' yarn workspace lms practice:migrate` (safe to run again; it never reads `DATABASE_URL`). The LMS Vercel build does **not** do this for you.
3. In Vercel (Production), set `PRACTICE_DATABASE_URL` and then `PRACTICE_ENDPOINT_ENABLED=true`, and redeploy.

Neon's free compute sleeps after about 5 idle minutes, so the first save after a quiet spell takes an extra second or two. That is normal.

The daily cron `GET /api/cron/practice-purge` (04:30 UTC, `CRON_SECRET`, see `vercel.json`) deletes expired items and rate-limit rows older than an hour from the practice database (it does nothing if `PRACTICE_DATABASE_URL` is unset).

## Safety

- No auth, and the routes read no session, user or other LMS table; the only environment variables they read start with `PRACTICE_` (the purge cron also checks `CRON_SECRET`). `test/practiceHandler.test.ts` fails if the practice code starts using the LMS connection, `DATABASE_URL`, sessions or other variables.
- Request bodies, keys and IP addresses are never logged; failures log the error name only.
- Responses are `Cache-Control: private, no-store` and `Cross-Origin-Resource-Policy: cross-origin` (`next.config.ts`, `lib/securityHeaders.ts`).

## Things that surprise people

- Vercel itself rejects request bodies over about 4.5 MB before our code runs. That 413 has no CORS headers, so a browser reports it as a CORS error. The 1 MB rule here handles everything between 1 and 4.5 MB.
- A trailing slash (`/api/practice/post/`) is redirected by Next.js with a 308 that has no CORS headers. Tell learners to leave it off.
- Behind a school or office network many learners share one IP, so they share one rate limit.

## Files

`lib/practice/` (config, http helpers, echo, memory limiter, handler: plain Request in, Response out) - `lib/server/practiceStore.ts` (store, limiter, purge) - `lib/server/practiceDb.ts` (the separate connection) - `lib/server/practiceSchema.ts` (tables and SQL) - `scripts/practice-migrate.ts` - `app/api/practice/[[...path]]/route.ts` - `app/api/cron/practice-purge/route.ts` - tests `test/practiceHandler.test.ts`, `test/practiceStore.test.ts`, `test/access.test.ts`.

## Try it

```bash
B=http://localhost:3002/api/practice     # the LMS dev server (yarn workspace lms dev)
curl -s -X POST $B/post -H 'Content-Type: application/json' -d '{"name":"Sam"}'
curl -s -i -X POST "$B/orders?key=sam-1" -H 'Content-Type: application/json' -d '{"name":"Sam"}'
curl -s "$B/orders?key=sam-1"
```

Locally, point `PRACTICE_DATABASE_URL` at a scratch database in your local Docker Postgres (`packages/db/README.md`), then run `yarn workspace lms practice:migrate`.
