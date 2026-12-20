# Mutanafisoon API

Most apps do not need this API: the npm package runs inside the app with no server and no key. Use the API when progress should follow a reader across devices.

We no longer issue new keys for our own instance (`https://mutanafisoon-api.tajweedoo.com`); existing keys keep working. Run the API on your own Cloudflare account instead.

## Run it yourself

1. Clone the repository, then `npm i` in the root and in `api/`.
2. `cd api && npx wrangler d1 create mutanafisoon`.
3. In `api/wrangler.toml`: put your `database_id`, delete the `routes` line (or use your own domain), and change `EMAIL_FROM`, `PUBLIC_URL`, `API_URL` and `ALLOWED_ORIGINS` to yours.
4. `npx wrangler d1 execute mutanafisoon --remote --file=schema.sql --config wrangler.toml`
5. `npx wrangler secret put ADMIN_TOKEN --config wrangler.toml` (a random string of at least 24 characters).
6. `npm run deploy`
7. Create a key for your app: send `POST /v1/key-requests` with the admin token, then approve it (both below). The key is shown once.

Email is optional. Without it, approvals still work and the key is in the approve response.

All bodies are JSON (camelCase). Every error has the same shape:

```json
{ "error": { "code": "invalid_field", "message": "email is not a valid address" } }
```

| Auth | Header |
| --- | --- |
| App | `Authorization: Bearer mtn_live_…` (32 chars after the prefix) |
| Admin | `Authorization: Bearer <ADMIN_TOKEN>` (secret, ≥ 24 chars) |

> **Keep the app key on your server.** Never ship it in a web page or mobile bundle — see `examples/node/server.ts`.

There is **no** leaderboard, ranking or "list learners" endpoint, by design (charter rule 2).

## Limits

| What | Limit |
| --- | --- |
| Events per request | 50 |
| Events per app | `EVENTS_PER_MINUTE` (default 1200) per minute → `429 rate_limited` with `retry-after: 60` |
| Key requests | 5 valid submissions per hour per IP (IP is stored only as a hash) |
| Failed admin logins | 20 per 15 minutes per IP → `429` |
| Body size | 64 KB (`/v1/events`), 16 KB (`/v1/key-requests`) → `413` |
| Event age | `at` up to 7 days in the past, ≤ 10 minutes in the future |
| Reference | ≤ 20 comma-separated parts per `ref` |
| Content type | bodies must be `application/json` → otherwise `415` |

## Public

### `GET /v1/health`
```bash
curl https://API/v1/health
```
```json
{ "ok": true, "version": "0.2.1", "time": "2026-11-18T12:00:00.000Z" }
```

### `GET /v1/bisharat`
The 17 bisharat with hadith, takhrij and source (cached for one hour).
```bash
curl https://API/v1/bisharat
```
```json
{ "bisharat": [ { "id": "harf", "row": 1, "trigger": "daily-reading", "priority": 90, "cooldownDays": 1,
  "message": "…", "hadith": "…", "takhrij": "…", "sourceUrl": "https://…", "status": "accepted" } ] }
```

### `POST /v1/key-requests`
Closed to the public unless `KEY_REQUESTS_OPEN=true`: without the admin token it returns `403 key_requests_closed`.

CORS allowed only for `ALLOWED_ORIGINS`; a browser request from any other `Origin` gets `403 origin_not_allowed` (server-to-server calls without `Origin` are accepted). `website` is a honeypot and must be empty.

| Field | Rule |
| --- | --- |
| `name` | 2–100 |
| `email` | valid address |
| `organization` | optional, ≤ 120 |
| `appName` | 2–100 |
| `appUrl` | optional http(s) URL |
| `platform` | `web` \| `ios` \| `android` \| `multi` \| `other` |
| `usersEstimate` | optional `<1k` \| `1k-10k` \| `10k-100k` \| `>100k` |
| `useCase` | 20–2000 |
| `locale` | `ar` (default) \| `en` |

```bash
curl -X POST https://API/v1/key-requests -H "authorization: Bearer $ADMIN_TOKEN" -H 'content-type: application/json' -d '{
  "name":"Ahmad","email":"dev@example.com","appName":"My Quran App","platform":"android",
  "useCase":"Daily wird reminders and progress for our students.","locale":"ar","website":""}'
```
`201`
```json
{ "request": { "id": "6a1f…", "status": "pending" } }
```
If `NOTIFY_WEBHOOK_URL` is set, it receives `{ "type": "key_request.created", "request": {…} }`.

## App routes

### `GET /v1/me`
```bash
curl https://API/v1/me -H "authorization: Bearer $MTN_KEY"
```
```json
{ "app": { "id": "1ae1…", "name": "My Quran App", "timeZone": "Africa/Cairo", "keyPrefix": "mtn_live_6Ztb", "createdAt": "…" } }
```
Revoked key → `403 key_revoked`; unknown key → `401 unauthorized`.

### `POST /v1/events`
Body: `{ "timeZone"?: IANA zone (default: the app's), "events": [ … ≤ 50 ] }` or a single event object.
Events of one learner are applied in order; each event gets its own result.

```bash
curl -X POST https://API/v1/events -H "authorization: Bearer $MTN_KEY" -H 'content-type: application/json' -d '{
  "timeZone": "Africa/Cairo",
  "events": [
    { "learnerId": "u_7f3a", "type": "wird.set", "wird": { "amount": 5, "unit": "ayat" } },
    { "learnerId": "u_7f3a", "type": "reading.completed", "ref": "2:1-5", "id": "evt-001" },
    { "learnerId": "u_7f3a", "type": "reading.completed", "ref": "2:999" }
  ] }'
```
```json
{
  "results": [
    { "ok": true, "index": 0, "recognitions": [] },
    { "ok": true, "index": 1, "recognitions": [
      { "type": "points", "reason": "opened", "points": 1, "total": 1, "label": "فتح المصحف", "message": "+1 نقطة — فتح المصحف" },
      { "type": "wird-kept", "day": "2026-11-18", "keptDays": 1, "message": "وفّيت وردك اليوم. يوم واحد من المداومة." },
      { "type": "points", "reason": "wird", "points": 10, "total": 11, "label": "الوفاء بالورد", "message": "+10 نقاط — الوفاء بالورد" },
      { "type": "bishara", "id": "harf", "message": "…", "hadith": "…", "takhrij": "…", "sourceUrl": "https://…" },
      { "type": "medal", "id": "first-wird", "title": "البداية", "description": "…", "message": "وسام جديد: البداية" }
    ] },
    { "ok": false, "index": 2, "error": { "code": "invalid_ref", "message": "Surah 2 has 286 ayat; got 999" } }
  ],
  "accepted": 2,
  "rejected": 1
}
```
A repeated `id` returns `"recognitions": []` (idempotent; ids are remembered for the 7-day late-arrival window). **Send an `id` with every event** so retries are safe — events without one cannot be de-duplicated.

Each learner in a batch succeeds or fails on its own: if saving one learner fails (`409 conflict` after retries, or `internal`), only that learner's events get `ok: false` and can be retried.

**Time zone:** each learner's zone is pinned on their first event. A different `timeZone` is adopted at most once every 24 hours (travel), so switching zones cannot create extra days. `?tz=` on progress is used only for a learner with no stored zone.

Event types and fields: see [INTEGRATION.md](INTEGRATION.md#events).

### `GET /v1/learners/:learnerId/progress?tz=`
```bash
curl "https://API/v1/learners/u_7f3a/progress?tz=Africa/Cairo" -H "authorization: Bearer $MTN_KEY"
```
```json
{ "progress": {
  "learnerId": "u_7f3a", "points": 11, "pointsLabel": "11 نقطة",
  "wird": { "amount": 5, "unit": "ayat", "setAt": "2026-11-18", "isDefault": false },
  "today": { "day": "2026-11-18", "opened": true, "ayat": 5, "pages": 0, "minutes": 0, "wirdDone": true, "wirdProgress": 1 },
  "mudawama": { "keptDays": 1, "currentRun": 1, "longestRun": 1, "lastKeptDay": "2026-11-18", "active": true },
  "canMakeUp": [],
  "medals": [ { "id": "first-wird", "title": "البداية", "description": "…", "earnedAt": "2026-11-18" } ],
  "khatma": { "completed": 0, "currentPercent": 0 }
} }
```

### `DELETE /v1/learners/:learnerId`
Right to erasure. Deletes everything stored for this learner in this app. `204`.
```bash
curl -X DELETE https://API/v1/learners/u_7f3a -H "authorization: Bearer $MTN_KEY"
```

## Admin

### `GET /v1/admin/key-requests?status=pending|approved|rejected`
```json
{ "requests": [ { "id": "…", "createdAt": "…", "name": "…", "email": "…", "organization": null, "appName": "…",
  "appUrl": null, "platform": "web", "usersEstimate": null, "useCase": "…", "locale": "ar",
  "status": "pending", "decidedAt": null, "appId": null } ] }
```

### `POST /v1/admin/key-requests/:id/approve`
Body `{ "timeZone": "Africa/Cairo" }`. `201`. **The key is returned once** — only its SHA-256 is stored.
```json
{ "app": { "id": "…", "name": "…", "keyPrefix": "mtn_live_6Ztb", "timeZone": "Africa/Cairo", "createdAt": "…", "requestId": "…", "active": true },
  "apiKey": "mtn_live_…" }
```
Already decided → `409 already_decided`. The webhook gets `key_request.approved`; it includes `apiKey` only if `WEBHOOK_INCLUDE_KEY=true`.

### `POST /v1/admin/key-requests/:id/reject`
`{ "request": { …, "status": "rejected" } }`

### `GET /v1/admin/apps`
```json
{ "apps": [ { "id": "…", "name": "…", "keyPrefix": "…", "timeZone": "…", "createdAt": "…", "requestId": "…", "active": true,
  "eventsTotal": 1234, "eventsLast30": 456 } ] }
```

### `POST /v1/admin/apps/:id/revoke`
`{ "app": { …, "active": false } }` — the key stops working immediately.

## Configuration

| Name | Kind | Default |
| --- | --- | --- |
| `ADMIN_TOKEN` | secret | — (admin routes return `503 admin_disabled` without it) |
| `NOTIFY_WEBHOOK_URL` | secret, optional | — |
| `KEY_REQUESTS_OPEN` | var | `false` (only the admin token can create a key request) |
| `ALLOWED_ORIGINS` | var | `http://localhost:4321` |
| `EVENTS_PER_MINUTE` | var | `1200` |
| `WEBHOOK_INCLUDE_KEY` | var | `false` |

Concurrency: learner state uses optimistic locking (`version` column, compare-and-swap, up to 5 retries → `409 conflict`), so two isolates writing the same learner never lose an update.
