/**
 * Mutanafisoon hosted API — Cloudflare Worker + D1.
 * Charter: no leaderboard / no cross-learner comparison endpoint exists, by design.
 */
import { BISHARAT, VERSION, createMutanafisoon, isValidTimeZone, learnerIdProblem } from '../../src/index.js';
import type { LearnerState, MutanafisoonEvent, Recognition, StorageAdapter } from '../../src/index.js';
import type { D1Database, ExecutionContextLike } from './d1.js';
import { notifyAdminNewRequest, sendKeyApproved, sendRequestRejected, type EmailBinding } from './email.js';
import {
  HttpError,
  cleanText,
  errorResponse,
  isEmail,
  isHttpUrl,
  json,
  newApiKey,
  readJson,
  safeEqual,
  sha256Hex,
  utcDay,
} from './util.js';

export interface Env {
  DB: D1Database;
  /** Secret, ≥ 24 chars. Admin routes are disabled without it. */
  ADMIN_TOKEN?: string;
  /** Secret (optional): n8n / Slack-style webhook for new key requests. */
  NOTIFY_WEBHOOK_URL?: string;
  /** Comma-separated origins allowed to POST /v1/key-requests from a browser. */
  ALLOWED_ORIGINS?: string;
  /** Per-app event budget per minute (default 1200). */
  EVENTS_PER_MINUTE?: string;
  /** "true" to include the new API key in the approval webhook (default: never). */
  WEBHOOK_INCLUDE_KEY?: string;
  /** Cloudflare Email Service binding (`send_email`). Without it, emails are logged as not_configured. */
  EMAIL?: EmailBinding;
  /** Sender address on an onboarded domain (var). */
  EMAIL_FROM?: string;
  /** Where new-request notifications go (secret). */
  ADMIN_EMAIL?: string;
  PUBLIC_URL?: string;
  API_URL?: string;
  /** Amazon SES (used when the Cloudflare EMAIL binding is absent): region var + IAM secrets. */
  AWS_SES_REGION?: string;
  AWS_ACCESS_KEY_ID?: string;
  AWS_SECRET_ACCESS_KEY?: string;
}

interface App {
  id: string;
  name: string;
  key_prefix: string;
  time_zone: string;
  created_at: string;
  active: number;
  request_id: string | null;
}

const MAX_EVENTS_PER_REQUEST = 50;
const MAX_BODY = 64 * 1024;
const KEY_REQUESTS_PER_HOUR = 5;
const ADMIN_FAILURES_PER_15_MIN = 20;
const CAS_RETRIES = 5;
const PLATFORMS = ['web', 'ios', 'android', 'multi', 'other'];
const USER_ESTIMATES = ['<1k', '1k-10k', '10k-100k', '>100k'];

/* ------------------------------------------------------------------ CORS */

function allowedOrigins(env: Env): string[] {
  return (env.ALLOWED_ORIGINS ?? '')
    .split(',')
    .map((s) => s.trim().replace(/\/+$/, ''))
    .filter(Boolean);
}

function corsHeaders(req: Request, env: Env, restricted: boolean): Record<string, string> {
  const base = {
    'access-control-allow-methods': 'GET, POST, DELETE, OPTIONS',
    'access-control-allow-headers': 'authorization, content-type',
    'access-control-max-age': '86400',
  };
  if (!restricted) return { ...base, 'access-control-allow-origin': '*' };
  const origin = req.headers.get('origin');
  const allowed = allowedOrigins(env);
  if (origin && (allowed.includes(origin) || allowed.includes('*'))) {
    return { ...base, 'access-control-allow-origin': origin, vary: 'Origin' };
  }
  return { vary: 'Origin' };
}

/* ------------------------------------------------------------ rate limits */

async function hit(env: Env, bucket: string, windowSeconds: number, by = 1): Promise<number> {
  const now = Math.floor(Date.now() / 1000);
  const win = now - (now % windowSeconds);
  const row = await env.DB.prepare(
    `INSERT INTO rate_limits (bucket, "window", count) VALUES (?, ?, ?)
     ON CONFLICT (bucket, "window") DO UPDATE SET count = count + excluded.count
     RETURNING count`,
  )
    .bind(bucket, win, by)
    .first<{ count: number }>();
  return row?.count ?? by;
}

async function cleanupRateLimits(env: Env): Promise<void> {
  const cutoff = Math.floor(Date.now() / 1000) - 2 * 3600;
  await env.DB.prepare(`DELETE FROM rate_limits WHERE "window" < ?`).bind(cutoff).run();
}

async function clientBucket(req: Request): Promise<string> {
  const ip = req.headers.get('cf-connecting-ip') ?? req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ?? 'unknown';
  // Store a hash, not the IP itself.
  return (await sha256Hex(`mtn:${ip}`)).slice(0, 24);
}

/* ------------------------------------------------------------------- auth */

async function requireApp(req: Request, env: Env): Promise<App> {
  const auth = req.headers.get('authorization') ?? '';
  const m = /^Bearer\s+(mtn_live_[A-Za-z0-9]{32})$/.exec(auth);
  if (!m) throw new HttpError(401, 'unauthorized', 'Missing or malformed API key (Authorization: Bearer mtn_live_…)');
  const hash = await sha256Hex(m[1]);
  const app = await env.DB.prepare(
    'SELECT id, name, key_prefix, time_zone, created_at, active, request_id FROM apps WHERE key_hash = ?',
  )
    .bind(hash)
    .first<App>();
  if (!app) throw new HttpError(401, 'unauthorized', 'Unknown API key');
  if (!app.active) throw new HttpError(403, 'key_revoked', 'This API key has been revoked');
  return app;
}

async function requireAdmin(req: Request, env: Env): Promise<void> {
  const token = env.ADMIN_TOKEN ?? '';
  if (token.length < 24) throw new HttpError(503, 'admin_disabled', 'ADMIN_TOKEN is not configured (≥ 24 characters)');
  const bucket = `adm:${await clientBucket(req)}`;
  const m = /^Bearer\s+(.+)$/.exec(req.headers.get('authorization') ?? '');
  const ok = m ? await safeEqual(m[1], token) : false;
  if (!ok) {
    const failures = await hit(env, bucket, 900);
    if (failures > ADMIN_FAILURES_PER_15_MIN) {
      throw new HttpError(429, 'rate_limited', 'Too many failed attempts; try again later', { 'retry-after': '900' });
    }
    throw new HttpError(401, 'unauthorized', 'Invalid admin token');
  }
}

/* ----------------------------------------------------------------- engine */

/** Storage adapter around one already-loaded learner state. */
class OneLearnerStorage implements StorageAdapter {
  dirty = false;
  erased = false;
  constructor(public state: LearnerState | null) {}
  get(): LearnerState | null {
    return this.state ? (JSON.parse(JSON.stringify(this.state)) as LearnerState) : null;
  }
  set(_id: string, s: LearnerState): void {
    this.state = s;
    this.dirty = true;
  }
  delete(): void {
    this.state = null;
    this.erased = true;
  }
}

function engineFor(storage: StorageAdapter, timeZone: string) {
  // strict: invalid events reject and are reported per event.
  return createMutanafisoon({ storage, timeZone, strict: true });
}

async function loadState(env: Env, appId: string, learnerId: string) {
  return env.DB.prepare('SELECT state, version FROM learner_state WHERE app_id = ? AND learner_id = ?')
    .bind(appId, learnerId)
    .first<{ state: string; version: number }>();
}

/** Compare-and-swap write. Returns false on a concurrent modification. */
async function saveState(
  env: Env,
  appId: string,
  learnerId: string,
  state: LearnerState,
  version: number | null,
): Promise<boolean> {
  const now = new Date().toISOString();
  const text = JSON.stringify(state);
  const res =
    version === null
      ? await env.DB.prepare(
          `INSERT INTO learner_state (app_id, learner_id, state, version, updated_at) VALUES (?, ?, ?, 1, ?)
           ON CONFLICT (app_id, learner_id) DO NOTHING`,
        )
          .bind(appId, learnerId, text, now)
          .run()
      : await env.DB.prepare(
          `UPDATE learner_state SET state = ?, version = version + 1, updated_at = ?
           WHERE app_id = ? AND learner_id = ? AND version = ?`,
        )
          .bind(text, now, appId, learnerId, version)
          .run();
  return (res.meta.changes ?? 0) === 1;
}

type EventResult =
  | { ok: true; index: number; recognitions: Recognition[] }
  | { ok: false; index: number; error: { code: string; message: string } };

function eventError(index: number, err: unknown): EventResult {
  const e = err as { code?: string; message?: string };
  return { ok: false, index, error: { code: e?.code ?? 'invalid_event', message: e?.message ?? 'Invalid event' } };
}

async function processLearner(
  env: Env,
  app: App,
  learnerId: string,
  items: { index: number; event: MutanafisoonEvent }[],
  timeZone: string,
): Promise<EventResult[]> {
  for (let attempt = 0; attempt < CAS_RETRIES; attempt++) {
    const row = await loadState(env, app.id, learnerId);
    const storage = new OneLearnerStorage(row ? (JSON.parse(row.state) as LearnerState) : null);
    const engine = engineFor(storage, timeZone);
    const results: EventResult[] = [];
    for (const { index, event } of items) {
      try {
        results.push({ ok: true, index, recognitions: await engine.track(event) });
      } catch (err) {
        results.push(eventError(index, err));
      }
    }
    if (!storage.dirty || !storage.state) return results;
    if (await saveState(env, app.id, learnerId, storage.state, row ? row.version : null)) return results;
    // Someone else wrote this learner meanwhile: recompute from the fresh state.
  }
  throw new HttpError(409, 'conflict', `Too many concurrent writes for learner ${learnerId}; retry`);
}

/* ----------------------------------------------------------------- routes */

async function postEvents(req: Request, env: Env, app: App): Promise<Response> {
  const body = (await readJson(req, MAX_BODY)) as Record<string, unknown>;
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw new HttpError(400, 'invalid_body', 'Send { events: [...] } or a single event object');
  }
  const events = (Array.isArray(body.events) ? body.events : body.type ? [body] : null) as MutanafisoonEvent[] | null;
  if (!events || events.length === 0) throw new HttpError(400, 'invalid_body', 'No events');
  if (events.length > MAX_EVENTS_PER_REQUEST) {
    throw new HttpError(400, 'too_many_events', `At most ${MAX_EVENTS_PER_REQUEST} events per request`);
  }
  const tz = body.timeZone ?? app.time_zone;
  if (!isValidTimeZone(tz)) throw new HttpError(400, 'invalid_time_zone', 'timeZone must be an IANA zone, e.g. "Africa/Cairo"');

  const limit = Math.max(1, Number(env.EVENTS_PER_MINUTE ?? '1200') || 1200);
  const used = await hit(env, `ev:${app.id}`, 60, events.length);
  if (used > limit) {
    throw new HttpError(429, 'rate_limited', `Event budget is ${limit}/minute per app`, { 'retry-after': '60' });
  }

  const results: EventResult[] = new Array(events.length);
  const groups = new Map<string, { index: number; event: MutanafisoonEvent }[]>();
  events.forEach((event, index) => {
    const id = (event as { learnerId?: unknown })?.learnerId;
    const problem = learnerIdProblem(id);
    if (!event || typeof event !== 'object' || problem) {
      results[index] = { ok: false, index, error: { code: 'invalid_learner_id', message: problem ?? 'Invalid event' } };
      return;
    }
    const list = groups.get(id as string) ?? [];
    list.push({ index, event });
    groups.set(id as string, list);
  });

  // Each learner succeeds or fails on its own: a conflict for one learner never fails
  // (or half-saves) the others, so clients can safely retry just the failed events.
  await Promise.all(
    [...groups].map(async ([learnerId, items]) => {
      try {
        for (const r of await processLearner(env, app, learnerId, items, tz)) results[r.index] = r;
      } catch (err) {
        const e = err instanceof HttpError ? err : null;
        if (!e) console.error('learner batch failed', err);
        for (const { index } of items) {
          results[index] = {
            ok: false,
            index,
            error: { code: e?.code ?? 'internal', message: e?.message ?? 'Could not save; retry this event' },
          };
        }
      }
    }),
  );

  const accepted = results.filter((r) => r.ok).length;
  if (accepted) {
    await env.DB.prepare(
      `INSERT INTO usage_daily (app_id, day, events) VALUES (?, ?, ?)
       ON CONFLICT (app_id, day) DO UPDATE SET events = events + excluded.events`,
    )
      .bind(app.id, utcDay(), accepted)
      .run();
  }
  return json({ results, accepted, rejected: results.length - accepted });
}

async function getProgress(env: Env, app: App, learnerId: string, url: URL): Promise<Response> {
  const tz = url.searchParams.get('tz') ?? app.time_zone;
  if (!isValidTimeZone(tz)) throw new HttpError(400, 'invalid_time_zone', 'tz must be an IANA zone');
  const row = await loadState(env, app.id, learnerId);
  const storage = new OneLearnerStorage(row ? (JSON.parse(row.state) as LearnerState) : null);
  const progress = await engineFor(storage, tz).getProgress(learnerId);
  return json({ progress });
}

async function deleteLearner(env: Env, app: App, learnerId: string): Promise<Response> {
  await env.DB.prepare('DELETE FROM learner_state WHERE app_id = ? AND learner_id = ?').bind(app.id, learnerId).run();
  return new Response(null, { status: 204 });
}

async function notify(env: Env, ctx: ExecutionContextLike, payload: unknown): Promise<void> {
  const url = env.NOTIFY_WEBHOOK_URL;
  if (!url || !isHttpUrl(url)) return;
  ctx.waitUntil(
    fetch(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(payload),
    }).then(
      () => undefined,
      () => undefined,
    ),
  );
}

async function postKeyRequest(req: Request, env: Env, ctx: ExecutionContextLike): Promise<Response> {
  // Browsers always send Origin on cross-site POSTs; refuse ones not allowed (CORS alone does not stop simple requests).
  const origin = req.headers.get('origin');
  if (origin && !allowedOrigins(env).some((o) => o === origin || o === '*')) {
    throw new HttpError(403, 'origin_not_allowed', 'This origin may not submit key requests');
  }
  const body = (await readJson(req, 16 * 1024)) as Record<string, unknown>;
  if (!body || typeof body !== 'object') throw new HttpError(400, 'invalid_body', 'Expected an object');
  // Honeypot: bots fill hidden fields. Pretend success, store nothing.
  if (typeof body.website === 'string' && body.website.trim() !== '') {
    return json({ request: { id: crypto.randomUUID(), status: 'pending' } }, 201);
  }
  const name = cleanText(body.name, 'name', { min: 2, max: 100, required: true })!;
  const email = cleanText(body.email, 'email', { min: 6, max: 254, required: true })!;
  if (!isEmail(email)) throw new HttpError(400, 'invalid_field', 'email is not a valid address');
  const organization = cleanText(body.organization, 'organization', { max: 120 });
  const appName = cleanText(body.appName, 'appName', { min: 2, max: 100, required: true })!;
  const appUrl = cleanText(body.appUrl, 'appUrl', { max: 300 });
  if (appUrl && !isHttpUrl(appUrl)) throw new HttpError(400, 'invalid_field', 'appUrl must be an http(s) URL');
  const platform = cleanText(body.platform, 'platform', { max: 10, required: true })!;
  if (!PLATFORMS.includes(platform)) throw new HttpError(400, 'invalid_field', `platform must be one of ${PLATFORMS.join(', ')}`);
  const usersEstimate = cleanText(body.usersEstimate, 'usersEstimate', { max: 10 });
  if (usersEstimate && !USER_ESTIMATES.includes(usersEstimate)) {
    throw new HttpError(400, 'invalid_field', `usersEstimate must be one of ${USER_ESTIMATES.join(', ')}`);
  }
  const useCase = cleanText(body.useCase, 'useCase', { min: 20, max: 2000, required: true })!;
  const locale = body.locale === 'en' ? 'en' : 'ar';
  // Showcase is strictly opt-in: only an explicit `true` counts as consent.
  if (body.showcase !== undefined && typeof body.showcase !== 'boolean') {
    throw new HttpError(400, 'invalid_field', 'showcase must be true or false');
  }
  const showcase = body.showcase === true ? 1 : 0;
  const logoUrl = cleanLogoUrl(body.logoUrl);

  // Count only well-formed submissions, so a typo does not lock a person out.
  const bucket = `kr:${await clientBucket(req)}`;
  const count = await hit(env, bucket, 3600);
  if (count > KEY_REQUESTS_PER_HOUR) {
    throw new HttpError(429, 'rate_limited', 'Too many requests from this address; try again in an hour', {
      'retry-after': '3600',
    });
  }

  const id = crypto.randomUUID();
  const createdAt = new Date().toISOString();
  await env.DB.prepare(
    `INSERT INTO key_requests (id, created_at, name, email, organization, app_name, app_url, platform, users_estimate, use_case, locale, status, showcase_opt_in, logo_url)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?, ?)`,
  )
    .bind(id, createdAt, name, email, organization, appName, appUrl, platform, usersEstimate, useCase, locale, showcase, logoUrl)
    .run();
  if (Math.random() < 0.05) ctx.waitUntil(cleanupRateLimits(env).catch(() => undefined));
  await notify(env, ctx, {
    type: 'key_request.created',
    request: { id, createdAt, name, email, organization, appName, appUrl, platform, usersEstimate, useCase, locale, showcase: !!showcase, logoUrl },
  });
  // Notify the admin in the background; the requester's response never waits on email.
  ctx.waitUntil(
    notifyAdminNewRequest(env, { id, name, email, organization, appName, appUrl, platform, usersEstimate, useCase, locale, showcase: !!showcase }).catch(
      () => undefined,
    ),
  );
  return json({ request: { id, status: 'pending' } }, 201);
}

function requestOut(r: Record<string, unknown>) {
  return {
    id: r.id,
    createdAt: r.created_at,
    name: r.name,
    email: r.email,
    organization: r.organization,
    appName: r.app_name,
    appUrl: r.app_url,
    platform: r.platform,
    usersEstimate: r.users_estimate,
    useCase: r.use_case,
    locale: r.locale,
    status: r.status,
    decidedAt: r.decided_at,
    appId: r.app_id,
    showcase: !!r.showcase_opt_in,
    logoUrl: r.logo_url ?? null,
  };
}

function appOut(a: Record<string, unknown>) {
  return {
    id: a.id,
    name: a.name,
    keyPrefix: a.key_prefix,
    timeZone: a.time_zone,
    createdAt: a.created_at,
    requestId: a.request_id ?? null,
    active: !!a.active,
    showcase: {
      optedIn: !!a.showcase_opt_in,
      approved: !!a.showcase_approved,
      logoUrl: a.logo_url ?? null,
      url: a.public_url ?? null,
    },
  };
}

/** Logos are shown on our public page: https only, no credentials, sane length. */
function cleanLogoUrl(value: unknown): string | null {
  const v = cleanText(value, 'logoUrl', { max: 400 });
  if (!v) return null;
  if (!isHttpUrl(v) || !v.startsWith('https://')) throw new HttpError(400, 'invalid_field', 'logoUrl must be an https URL');
  return v;
}

/** Days of real usage needed for an app to count as "active" in the showcase. */
const SHOWCASE_ACTIVE_DAYS = 30;

async function listShowcase(env: Env): Promise<Response> {
  const since = utcDay(new Date(Date.now() - (SHOWCASE_ACTIVE_DAYS - 1) * 86_400_000));
  // Name, logo and link only — no counts and no ranking (charter: no comparison).
  const { results } = await env.DB.prepare(
    `SELECT a.name, a.logo_url, a.public_url FROM apps a
     WHERE a.active = 1 AND a.showcase_opt_in = 1 AND a.showcase_approved = 1
       AND EXISTS (SELECT 1 FROM usage_daily u WHERE u.app_id = a.id AND u.day >= ? AND u.events > 0)
     ORDER BY a.name COLLATE NOCASE LIMIT 200`,
  )
    .bind(since)
    .all<Record<string, unknown>>();
  return json(
    { apps: results.map((a) => ({ name: a.name, logoUrl: a.logo_url ?? null, url: a.public_url ?? null })) },
    200,
    { 'cache-control': 'public, max-age=600' },
  );
}

/** Admin: show/hide an app in the showcase, optionally fixing its public name, logo or link. */
async function setShowcase(req: Request, env: Env, id: string): Promise<Response> {
  const body = ((await readJson(req, 4096, true)) ?? {}) as Record<string, unknown>;
  if (typeof body.show !== 'boolean') throw new HttpError(400, 'invalid_field', 'show must be true or false');
  const app = await env.DB.prepare('SELECT * FROM apps WHERE id = ?').bind(id).first<Record<string, unknown>>();
  if (!app) throw new HttpError(404, 'not_found', 'No such app');
  // Consent belongs to the app owner. The admin may record consent given elsewhere (e.g. by email).
  const optedIn = !!app.showcase_opt_in || body.consentRecorded === true;
  if (body.show && !optedIn) {
    throw new HttpError(409, 'no_consent', 'The app owner has not opted in to the showcase');
  }
  const name = cleanText(body.name, 'name', { min: 2, max: 100 }) ?? (app.name as string);
  const logoUrl = body.logoUrl === undefined ? (app.logo_url as string | null) : cleanLogoUrl(body.logoUrl);
  let url = body.url === undefined ? (app.public_url as string | null) : cleanText(body.url, 'url', { max: 300 });
  if (url && (!isHttpUrl(url) || !url.startsWith('https://'))) throw new HttpError(400, 'invalid_field', 'url must be an https URL');
  url = url || null;
  await env.DB.prepare(
    `UPDATE apps SET showcase_approved = ?, showcase_opt_in = ?, name = ?, logo_url = ?, public_url = ? WHERE id = ?`,
  )
    .bind(body.show ? 1 : 0, optedIn ? 1 : 0, name, logoUrl, url, id)
    .run();
  const out = await env.DB.prepare('SELECT * FROM apps WHERE id = ?').bind(id).first<Record<string, unknown>>();
  return json({ app: appOut(out!) });
}

/** App owner: opt in or out of the showcase at any time (opting out hides it immediately). */
async function setMyShowcase(req: Request, env: Env, app: App): Promise<Response> {
  const body = ((await readJson(req, 4096)) ?? {}) as Record<string, unknown>;
  if (typeof body.optIn !== 'boolean') throw new HttpError(400, 'invalid_field', 'optIn must be true or false');
  const logoUrl = body.logoUrl === undefined ? undefined : cleanLogoUrl(body.logoUrl);
  if (body.optIn) {
    await env.DB.prepare(`UPDATE apps SET showcase_opt_in = 1, logo_url = COALESCE(?, logo_url) WHERE id = ?`)
      .bind(logoUrl ?? null, app.id)
      .run();
  } else {
    await env.DB.prepare(`UPDATE apps SET showcase_opt_in = 0, showcase_approved = 0 WHERE id = ?`).bind(app.id).run();
  }
  return json({ showcase: { optedIn: body.optIn } });
}

async function listKeyRequests(env: Env, url: URL): Promise<Response> {
  const status = url.searchParams.get('status');
  if (status && !['pending', 'approved', 'rejected'].includes(status)) {
    throw new HttpError(400, 'invalid_field', 'status must be pending, approved or rejected');
  }
  const stmt = status
    ? env.DB.prepare('SELECT * FROM key_requests WHERE status = ? ORDER BY created_at DESC LIMIT 200').bind(status)
    : env.DB.prepare('SELECT * FROM key_requests ORDER BY created_at DESC LIMIT 200');
  const { results } = await stmt.all<Record<string, unknown>>();
  // Attach each request's email history so the admin can see what was sent and what failed.
  const ids = results.map((r) => r.id as string);
  const emails = new Map<string, Record<string, unknown>[]>();
  if (ids.length) {
    const { results: logs } = await env.DB.prepare(
      `SELECT request_id, kind, status, error_code, created_at FROM email_log
       WHERE request_id IN (${ids.map(() => '?').join(',')}) ORDER BY created_at`,
    )
      .bind(...ids)
      .all<Record<string, unknown>>();
    for (const l of logs) {
      const list = emails.get(l.request_id as string) ?? [];
      list.push({ kind: l.kind, status: l.status, errorCode: l.error_code ?? null, at: l.created_at });
      emails.set(l.request_id as string, list);
    }
  }
  return json({ requests: results.map((r) => ({ ...requestOut(r), emails: emails.get(r.id as string) ?? [] })) });
}

async function approveKeyRequest(req: Request, env: Env, ctx: ExecutionContextLike, id: string): Promise<Response> {
  const body = ((await readJson(req, 4096, true)) ?? {}) as Record<string, unknown>;
  const timeZone = (body?.timeZone as string | undefined) ?? 'UTC';
  if (!isValidTimeZone(timeZone)) throw new HttpError(400, 'invalid_time_zone', 'timeZone must be an IANA zone');
  const request = await env.DB.prepare('SELECT * FROM key_requests WHERE id = ?').bind(id).first<Record<string, unknown>>();
  if (!request) throw new HttpError(404, 'not_found', 'No such key request');
  if (request.status !== 'pending') throw new HttpError(409, 'already_decided', `Request is already ${request.status}`);

  const appId = crypto.randomUUID();
  const { key, prefix } = newApiKey();
  const keyHash = await sha256Hex(key);
  const now = new Date().toISOString();
  // Atomic: the app is created only if the request is still pending.
  const [ins] = await env.DB.batch([
    env.DB.prepare(
      `INSERT INTO apps (id, name, key_hash, key_prefix, time_zone, created_at, request_id, active, showcase_opt_in, showcase_approved, logo_url, public_url)
       SELECT ?, app_name, ?, ?, ?, ?, id, 1, showcase_opt_in, 0, logo_url,
              CASE WHEN app_url LIKE 'https://%' THEN app_url ELSE NULL END
       FROM key_requests WHERE id = ? AND status = 'pending'`,
    ).bind(appId, keyHash, prefix, timeZone, now, id),
    env.DB.prepare(
      `UPDATE key_requests SET status = 'approved', decided_at = ?, app_id = ?
       WHERE id = ? AND status = 'pending' AND EXISTS (SELECT 1 FROM apps WHERE id = ?)`,
    ).bind(now, appId, id, appId),
  ]);
  if ((ins.meta.changes ?? 0) !== 1) throw new HttpError(409, 'already_decided', 'Request was decided concurrently');
  const app = await env.DB.prepare('SELECT * FROM apps WHERE id = ?').bind(appId).first<Record<string, unknown>>();
  await notify(env, ctx, {
    type: 'key_request.approved',
    request: requestOut({ ...request, status: 'approved', decided_at: now, app_id: appId }),
    app: appOut(app!),
    // Only ever over TLS.
    ...(env.WEBHOOK_INCLUDE_KEY === 'true' && env.NOTIFY_WEBHOOK_URL?.startsWith('https://') ? { apiKey: key } : {}),
  });
  // Email the key to the developer and report the outcome to the admin (who still sees the key once).
  const email = await sendKeyApproved(
    env,
    { id, name: String(request.name), email: String(request.email), appName: String(request.app_name), locale: String(request.locale) },
    key,
    timeZone,
  );
  return json({ app: appOut(app!), apiKey: key, email }, 201);
}

async function rejectKeyRequest(env: Env, ctx: ExecutionContextLike, id: string): Promise<Response> {
  const now = new Date().toISOString();
  const res = await env.DB.prepare(
    `UPDATE key_requests SET status = 'rejected', decided_at = ? WHERE id = ? AND status = 'pending'`,
  )
    .bind(now, id)
    .run();
  const request = await env.DB.prepare('SELECT * FROM key_requests WHERE id = ?').bind(id).first<Record<string, unknown>>();
  if (!request) throw new HttpError(404, 'not_found', 'No such key request');
  if ((res.meta.changes ?? 0) !== 1) throw new HttpError(409, 'already_decided', `Request is already ${request.status}`);
  await notify(env, ctx, { type: 'key_request.rejected', request: requestOut(request) });
  const email = await sendRequestRejected(env, {
    id,
    name: String(request.name),
    email: String(request.email),
    appName: String(request.app_name),
    locale: String(request.locale),
  });
  return json({ request: requestOut(request), email });
}

async function listApps(env: Env): Promise<Response> {
  const since = utcDay(new Date(Date.now() - 29 * 86_400_000));
  const { results } = await env.DB.prepare(
    `SELECT a.*, COALESCE(SUM(u.events), 0) AS events_total,
            COALESCE(SUM(CASE WHEN u.day >= ? THEN u.events ELSE 0 END), 0) AS events_last30
     FROM apps a LEFT JOIN usage_daily u ON u.app_id = a.id
     GROUP BY a.id ORDER BY a.created_at DESC LIMIT 500`,
  )
    .bind(since)
    .all<Record<string, unknown>>();
  return json({
    apps: results.map((a) => ({ ...appOut(a), eventsTotal: Number(a.events_total), eventsLast30: Number(a.events_last30) })),
  });
}

async function revokeApp(env: Env, id: string): Promise<Response> {
  await env.DB.prepare('UPDATE apps SET active = 0 WHERE id = ?').bind(id).run();
  const app = await env.DB.prepare('SELECT * FROM apps WHERE id = ?').bind(id).first<Record<string, unknown>>();
  if (!app) throw new HttpError(404, 'not_found', 'No such app');
  return json({ app: appOut(app) });
}

/* ----------------------------------------------------------------- router */

function learnerFromPath(raw: string): string {
  let id: string;
  try {
    id = decodeURIComponent(raw);
  } catch {
    throw new HttpError(400, 'invalid_learner_id', 'Bad learner id encoding');
  }
  const problem = learnerIdProblem(id);
  if (problem) throw new HttpError(400, 'invalid_learner_id', problem);
  return id;
}

async function route(req: Request, env: Env, ctx: ExecutionContextLike, url: URL): Promise<Response> {
  const { pathname: p } = url;
  const m = req.method;

  if (p === '/v1/health' && m === 'GET') return json({ ok: true, version: VERSION, time: new Date().toISOString() });
  if (p === '/v1/bisharat' && m === 'GET') {
    return json({ bisharat: BISHARAT }, 200, { 'cache-control': 'public, max-age=3600' });
  }
  if (p === '/v1/key-requests' && m === 'POST') return postKeyRequest(req, env, ctx);
  if (p === '/v1/showcase' && m === 'GET') return listShowcase(env);

  if (p.startsWith('/v1/admin/')) {
    await requireAdmin(req, env);
    if (p === '/v1/admin/key-requests' && m === 'GET') return listKeyRequests(env, url);
    let r = /^\/v1\/admin\/key-requests\/([\w-]{1,64})\/(approve|reject)$/.exec(p);
    if (r && m === 'POST') return r[2] === 'approve' ? approveKeyRequest(req, env, ctx, r[1]) : rejectKeyRequest(env, ctx, r[1]);
    if (p === '/v1/admin/apps' && m === 'GET') return listApps(env);
    r = /^\/v1\/admin\/apps\/([\w-]{1,64})\/revoke$/.exec(p);
    if (r && m === 'POST') return revokeApp(env, r[1]);
    r = /^\/v1\/admin\/apps\/([\w-]{1,64})\/showcase$/.exec(p);
    if (r && m === 'POST') return setShowcase(req, env, r[1]);
    throw new HttpError(404, 'not_found', 'No such route');
  }

  if (p === '/v1/me' && m === 'GET') {
    const app = await requireApp(req, env);
    return json({ app: { id: app.id, name: app.name, timeZone: app.time_zone, keyPrefix: app.key_prefix, createdAt: app.created_at } });
  }
  if (p === '/v1/me/showcase' && m === 'POST') return setMyShowcase(req, env, await requireApp(req, env));
  if (p === '/v1/events' && m === 'POST') return postEvents(req, env, await requireApp(req, env));
  const lp = /^\/v1\/learners\/([^/]{1,400})(\/progress)?$/.exec(p);
  if (lp) {
    if (lp[2] && m === 'GET') {
      const app = await requireApp(req, env);
      return getProgress(env, app, learnerFromPath(lp[1]), url);
    }
    if (!lp[2] && m === 'DELETE') {
      const app = await requireApp(req, env);
      return deleteLearner(env, app, learnerFromPath(lp[1]));
    }
  }
  const known = ['/v1/health', '/v1/bisharat', '/v1/key-requests', '/v1/showcase', '/v1/me', '/v1/me/showcase', '/v1/events'];
  if (known.includes(p) || lp) throw new HttpError(405, 'method_not_allowed', `${m} is not allowed here`);
  throw new HttpError(404, 'not_found', 'No such route');
}

export default {
  async fetch(req: Request, env: Env, ctx: ExecutionContextLike): Promise<Response> {
    const url = new URL(req.url);
    const restricted = url.pathname === '/v1/key-requests';
    const cors = corsHeaders(req, env, restricted);
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
    let res: Response;
    try {
      res = await route(req, env, ctx, url);
    } catch (err) {
      if (err instanceof HttpError) {
        res = errorResponse(err.status, err.code, err.message, err.headers);
      } else {
        console.error('unhandled', err);
        res = errorResponse(500, 'internal', 'Internal error');
      }
    }
    const headers = new Headers(res.headers);
    for (const [k, v] of Object.entries(cors)) headers.set(k, v);
    headers.set('x-content-type-options', 'nosniff');
    if (!headers.has('cache-control')) headers.set('cache-control', 'no-store');
    return new Response(res.body, { status: res.status, headers });
  },
};
