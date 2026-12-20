# Changelog

## Unreleased (hosted API and site only)

- Removed the "Apps using Mutanafisoon" showcase: the page section, the form fields, the admin toggle, and the routes `GET /v1/showcase`, `POST /v1/me/showcase` and `POST /v1/admin/apps/:id/showcase`.
- The repository moved to https://github.com/tajweedoo/mutanafisoon. Old links redirect.
- Public key requests are closed (`KEY_REQUESTS_OPEN`, default `false`); the form is gone from the landing page. Existing keys keep working, and `docs/API.md` explains how to run the API yourself.
- The landing page is about the package: npm first, then the script file.
- The npm package is unchanged.

## 0.2.1

- Published on npm: `npm i @tajweedoo/mutanafisoon`. Install docs updated. No change to engine behaviour or stored state.

## 0.2.0 — open source

- License is now **Apache-2.0** (was MIT up to 0.1.0; copies taken under MIT keep that license). Added `NOTICE`, `CHARTER.md`, `CONTRIBUTING.md`, `SECURITY.md` and issue templates.
- Transactional email from the API through Amazon SES (or the Cloudflare `send_email` binding), logged per request (`email_log`, migration `0003`).
- Wording: "reader" for the wird and "user" for data, instead of "learner". The `learnerId` field and `/v1/learners` routes are unchanged.
- No change to engine behaviour or stored state.

## 0.1.0 — hosted beta (2026-11-18)

- Beta: hosted API only at https://mutanafisoon-api.tajweedoo.com; package open-sourced after the beta.
- Showcase "Apps using Mutanafisoon": owner opt-in, admin approval, active usage; name/logo/link only, no ranking. `GET /v1/showcase`, `POST /v1/me/showcase`, `POST /v1/admin/apps/:id/showcase`; D1 migration `0002_showcase.sql`.

- Engine: points for keeping the learner's own wird, mudawama (merciful runs, `maxGapDays ≥ 2`), istidrak, welcome-back, 11 default medals, khatma coverage (6236-bit set), surah completion across sessions.
- 17 accepted bisharat with night / bedtime / qiyam / Friday windows, priority, cooldowns and a per-day cap.
- Charter enforced in code: reward terms rejected (Arabic normalisation + English), no leaderboard API, no deductions.
- `locale: "ar" | "en"` for engine texts (bisharat stay Arabic).
- `prayerTimes` option: maghrib/fajr provider that wins over fixed night hours.
- Per-learner queues, idempotent event ids, events up to 7 days old.
- `createClient()` for the hosted API; `<mutanafisoon-card>` web component; IIFE bundle `window.Mutanafisoon`.
- Cloudflare Worker + D1: key requests (honeypot, 5/h/IP), admin approval (key shown once, SHA-256 stored), events (≤ 50/request, 1200/min/app), progress, erasure, revocation, usage stats, optimistic locking per learner.
- Landing page (ar/en) with a live demo of the real engine, and an admin page.
- Examples: React hook, React Native AsyncStorage adapter, Node server.
- Hardening from self-review: linear surah-completion check and ≤ 20 ref parts (CPU); per-learner results when a save fails (no half-saved batches); late older `wird.set` ignored; learner time zone pinned (one change per 24 h) and canonicalised; charter checked on every generated text (and double Arabic prefixes / English plurals); whole-number wirds; event ids de-duplicated by date (7-day window, cap 5000); phone numbers inside ids rejected; JSON content type required (415); foreign origins refused on key requests (403); API key never sent to a non-https webhook.
