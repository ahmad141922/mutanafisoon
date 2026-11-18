# Changelog

## 0.1.0 — unreleased (hosted beta)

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
