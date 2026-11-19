import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import worker, { type Env } from '../src/index';
import { createD1 } from './d1-mock';

const ADMIN = 'admin-token-'.padEnd(40, 'x');
const BASE = 'https://api.test';

let env: Env & { DB: ReturnType<typeof createD1> };
let waits: Promise<unknown>[];
const ctx = { waitUntil: (p: Promise<unknown>) => void waits.push(p) };

function call(method: string, path: string, opts: { body?: unknown; token?: string; headers?: Record<string, string> } = {}) {
  const headers: Record<string, string> = { 'cf-connecting-ip': '203.0.113.7', ...opts.headers };
  if (opts.token) headers.authorization = `Bearer ${opts.token}`;
  let body: string | undefined;
  if (opts.body !== undefined) {
    body = typeof opts.body === 'string' ? opts.body : JSON.stringify(opts.body);
    headers['content-type'] = 'application/json';
    headers['content-length'] = String(new TextEncoder().encode(body).length);
  }
  return worker.fetch(new Request(BASE + path, { method, headers, body }), env, ctx);
}

const validRequest = {
  name: 'أحمد',
  email: 'dev@example.com',
  organization: 'Tajweedoo',
  appName: 'Quran Reader',
  appUrl: 'https://example.com',
  platform: 'multi',
  usersEstimate: '1k-10k',
  useCase: 'We want to motivate learners to keep a daily wird in our app.',
  locale: 'ar',
  website: '',
};

async function approvedKey(timeZone = 'Africa/Cairo') {
  const r = await call('POST', '/v1/key-requests', { body: validRequest });
  const { request } = (await r.json()) as { request: { id: string } };
  const a = await call('POST', `/v1/admin/key-requests/${request.id}/approve`, { token: ADMIN, body: { timeZone } });
  expect(a.status).toBe(201);
  return (await a.json()) as { apiKey: string; app: { id: string; keyPrefix: string } };
}

beforeEach(() => {
  env = { DB: createD1(), ADMIN_TOKEN: ADMIN, ALLOWED_ORIGINS: 'https://mutanafisoon.pages.dev' };
  waits = [];
});
afterEach(() => {
  vi.unstubAllGlobals();
});

describe('public routes', () => {
  it('health and bisharat', async () => {
    const h = await call('GET', '/v1/health');
    expect(h.status).toBe(200);
    expect(await h.json()).toMatchObject({ ok: true });
    const b = await call('GET', '/v1/bisharat');
    expect(b.headers.get('cache-control')).toBe('public, max-age=3600');
    expect(((await b.json()) as { bisharat: unknown[] }).bisharat).toHaveLength(17);
    expect(b.headers.get('access-control-allow-origin')).toBe('*');
  });

  it('unknown routes and errors use { error: { code, message } }', async () => {
    const r = await call('GET', '/v1/nope');
    expect(r.status).toBe(404);
    expect(await r.json()).toEqual({ error: { code: 'not_found', message: expect.any(String) } });
    expect((await call('GET', '/v1/events')).status).toBe(405);
  });

  it('there is no leaderboard endpoint', async () => {
    for (const p of ['/v1/leaderboard', '/v1/learners', '/v1/rankings']) {
      expect((await call('GET', p)).status).toBe(404);
    }
  });
});

describe('key requests', () => {
  it('stores a valid request and notifies the webhook', async () => {
    const fetchSpy = vi.fn(async () => new Response('ok'));
    vi.stubGlobal('fetch', fetchSpy);
    env.NOTIFY_WEBHOOK_URL = 'https://n8n.example.com/webhook/x';
    const r = await call('POST', '/v1/key-requests', { body: validRequest });
    expect(r.status).toBe(201);
    await Promise.all(waits);
    expect(fetchSpy).toHaveBeenCalledOnce();
    const sent = JSON.parse((fetchSpy.mock.calls[0] as unknown as [string, RequestInit])[1].body as string);
    expect(sent.type).toBe('key_request.created');
    const list = await call('GET', '/v1/admin/key-requests?status=pending', { token: ADMIN });
    const { requests } = (await list.json()) as { requests: { appName: string }[] };
    expect(requests).toHaveLength(1);
    expect(requests[0].appName).toBe('Quran Reader');
  });

  it('validates fields', async () => {
    for (const patch of [
      { email: 'not-an-email' },
      { appUrl: 'javascript:alert(1)' },
      { platform: 'symbian' },
      { useCase: 'short' },
      { name: '' },
      { usersEstimate: 'lots' },
    ]) {
      const r = await call('POST', '/v1/key-requests', { body: { ...validRequest, ...patch } });
      expect(r.status, JSON.stringify(patch)).toBe(400);
    }
    expect((await call('POST', '/v1/key-requests', { body: '{bad' })).status).toBe(400);
    expect((await call('POST', '/v1/key-requests', { body: { ...validRequest, useCase: 'x'.repeat(20000) } })).status).toBe(413);
  });

  it('silently drops honeypot submissions', async () => {
    const r = await call('POST', '/v1/key-requests', { body: { ...validRequest, website: 'http://spam' } });
    expect(r.status).toBe(201);
    const list = await call('GET', '/v1/admin/key-requests', { token: ADMIN });
    expect(((await list.json()) as { requests: unknown[] }).requests).toHaveLength(0);
  });

  it('limits to 5 per hour per IP', async () => {
    for (let i = 0; i < 5; i++) expect((await call('POST', '/v1/key-requests', { body: validRequest })).status).toBe(201);
    const r = await call('POST', '/v1/key-requests', { body: validRequest });
    expect(r.status).toBe(429);
    const other = await call('POST', '/v1/key-requests', { body: validRequest, headers: { 'cf-connecting-ip': '198.51.100.1' } });
    expect(other.status).toBe(201);
  });

  it('CORS on key requests follows ALLOWED_ORIGINS', async () => {
    const ok = await call('OPTIONS', '/v1/key-requests', { headers: { origin: 'https://mutanafisoon.pages.dev' } });
    expect(ok.headers.get('access-control-allow-origin')).toBe('https://mutanafisoon.pages.dev');
    const bad = await call('OPTIONS', '/v1/key-requests', { headers: { origin: 'https://evil.example' } });
    expect(bad.headers.get('access-control-allow-origin')).toBeNull();
  });

  it('does not store IP addresses', async () => {
    await call('POST', '/v1/key-requests', { body: validRequest });
    const rows = env.DB.raw.prepare('SELECT bucket FROM rate_limits').all() as { bucket: string }[];
    expect(rows.every((r) => !r.bucket.includes('203.0.113.7'))).toBe(true);
  });
});

describe('admin', () => {
  it('requires a strong token, compared safely, with lockout', async () => {
    expect((await call('GET', '/v1/admin/apps')).status).toBe(401);
    expect((await call('GET', '/v1/admin/apps', { token: 'wrong' })).status).toBe(401);
    env.ADMIN_TOKEN = 'short';
    expect((await call('GET', '/v1/admin/apps', { token: 'short' })).status).toBe(503);
    env.ADMIN_TOKEN = ADMIN;
    for (let i = 0; i < 20; i++) await call('GET', '/v1/admin/apps', { token: 'guess' + i });
    expect((await call('GET', '/v1/admin/apps', { token: 'guess' })).status).toBe(429);
  });

  it('approves once, shows the key once, stores only its hash', async () => {
    const { apiKey, app } = await approvedKey();
    expect(apiKey).toMatch(/^mtn_live_[A-Za-z0-9]{32}$/);
    expect(apiKey.startsWith(app.keyPrefix)).toBe(true);
    const stored = env.DB.raw.prepare('SELECT * FROM apps').all() as Record<string, unknown>[];
    expect(JSON.stringify(stored)).not.toContain(apiKey);
    const reqs = (await (await call('GET', '/v1/admin/key-requests?status=approved', { token: ADMIN })).json()) as {
      requests: { id: string; appId: string }[];
    };
    expect(reqs.requests[0].appId).toBe(app.id);
    const again = await call('POST', `/v1/admin/key-requests/${reqs.requests[0].id}/approve`, { token: ADMIN, body: {} });
    expect(again.status).toBe(409);
    const rej = await call('POST', `/v1/admin/key-requests/${reqs.requests[0].id}/reject`, { token: ADMIN });
    expect(rej.status).toBe(409);
  });

  it('rejects requests and validates approval time zones', async () => {
    const r = await call('POST', '/v1/key-requests', { body: validRequest });
    const { request } = (await r.json()) as { request: { id: string } };
    expect((await call('POST', `/v1/admin/key-requests/${request.id}/approve`, { token: ADMIN, body: { timeZone: 'Nowhere/X' } })).status).toBe(400);
    const rej = await call('POST', `/v1/admin/key-requests/${request.id}/reject`, { token: ADMIN });
    expect(rej.status).toBe(200);
    expect(((await rej.json()) as { request: { status: string } }).request.status).toBe('rejected');
    expect((await call('POST', `/v1/admin/key-requests/nope/approve`, { token: ADMIN, body: {} })).status).toBe(404);
  });

  it('lists apps with event totals and revokes keys', async () => {
    const { apiKey, app } = await approvedKey();
    await call('POST', '/v1/events', { token: apiKey, body: { events: [{ learnerId: 'u_1', type: 'mushaf.opened' }, { learnerId: 'u_2', type: 'lesson.completed' }] } });
    const apps = (await (await call('GET', '/v1/admin/apps', { token: ADMIN })).json()) as { apps: { eventsTotal: number; eventsLast30: number; active: boolean }[] };
    expect(apps.apps[0]).toMatchObject({ eventsTotal: 2, eventsLast30: 2, active: true });
    const rv = await call('POST', `/v1/admin/apps/${app.id}/revoke`, { token: ADMIN });
    expect(((await rv.json()) as { app: { active: boolean } }).app.active).toBe(false);
    const me = await call('GET', '/v1/me', { token: apiKey });
    expect(me.status).toBe(403);
  });
});

describe('emails', () => {
  type Sent = { to: string; subject: string; text?: string; html?: string; replyTo?: unknown; from: unknown };
  function fakeEmail(fail?: string) {
    const sent: Sent[] = [];
    env.EMAIL = {
      async send(m) {
        if (fail) throw Object.assign(new Error('nope'), { code: fail });
        sent.push(m as Sent);
        return { messageId: `msg-${sent.length}` };
      },
    };
    env.ADMIN_EMAIL = 'owner@example.com';
    return sent;
  }
  const requestsWithEmails = async () =>
    ((await (await call('GET', '/v1/admin/key-requests', { token: ADMIN })).json()) as {
      requests: { id: string; emails: { kind: string; status: string; errorCode: string | null }[] }[];
    }).requests;

  it('notifies the admin of a new request, then emails the key on approval (logged as sent)', async () => {
    const sent = fakeEmail();
    const r = await call('POST', '/v1/key-requests', { body: { ...validRequest, name: '<b>X</b>' } });
    await Promise.all(waits);
    expect(sent).toHaveLength(1);
    expect(sent[0].to).toBe('owner@example.com');
    expect(sent[0].html).toContain('&lt;b&gt;X&lt;/b&gt;');
    expect(sent[0].html).not.toContain('<b>X</b>');
    const { request } = (await r.json()) as { request: { id: string } };
    const a = await call('POST', `/v1/admin/key-requests/${request.id}/approve`, { token: ADMIN, body: { timeZone: 'Africa/Cairo' } });
    const out = (await a.json()) as { apiKey: string; email: { status: string; messageId: string } };
    expect(out.email).toMatchObject({ status: 'sent', messageId: 'msg-2' });
    expect(sent[1].to).toBe('dev@example.com');
    expect(sent[1].text).toContain(out.apiKey);
    expect(sent[1].subject).toContain('Quran Reader');
    expect(sent[1].replyTo).toBe('owner@example.com');
    const [req] = await requestsWithEmails();
    expect(req.emails.map((e) => `${e.kind}:${e.status}`)).toEqual(['admin_new_request:sent', 'key_approved:sent']);
    // The log never stores the key.
    expect(JSON.stringify(env.DB.raw.prepare('SELECT * FROM email_log').all())).not.toContain(out.apiKey);
  });

  it('English requests get English emails; rejection is polite and logged', async () => {
    const sent = fakeEmail();
    const r = await call('POST', '/v1/key-requests', { body: { ...validRequest, locale: 'en' } });
    const { request } = (await r.json()) as { request: { id: string } };
    const rej = await call('POST', `/v1/admin/key-requests/${request.id}/reject`, { token: ADMIN });
    expect(((await rej.json()) as { email: { status: string } }).email.status).toBe('sent');
    const last = sent[sent.length - 1];
    expect(last.subject).toMatch(/^About your Mutanafisoon request/);
  });

  it('records failures and missing configuration instead of hiding them', async () => {
    fakeEmail('E_SENDER_DOMAIN_NOT_AVAILABLE');
    const r = await call('POST', '/v1/key-requests', { body: validRequest });
    await Promise.all(waits);
    const { request } = (await r.json()) as { request: { id: string } };
    const a = await call('POST', `/v1/admin/key-requests/${request.id}/approve`, { token: ADMIN, body: {} });
    expect(a.status).toBe(201); // approval still succeeds; the key is shown to the admin
    expect(((await a.json()) as { email: unknown }).email).toEqual({ status: 'failed', errorCode: 'E_SENDER_DOMAIN_NOT_AVAILABLE' });
    delete env.EMAIL;
    const r2 = await call('POST', '/v1/key-requests', { body: validRequest, headers: { 'cf-connecting-ip': '198.51.100.9' } });
    await Promise.all(waits);
    const { request: q2 } = (await r2.json()) as { request: { id: string } };
    const reqs = await requestsWithEmails();
    expect(reqs.find((x) => x.id === request.id)!.emails.map((e) => e.status)).toEqual(['failed', 'failed']);
    expect(reqs.find((x) => x.id === q2.id)!.emails).toEqual([expect.objectContaining({ status: 'not_configured', errorCode: 'NO_BINDING' })]);
  });
});

describe('showcase', () => {
  async function approvedWith(extra: Record<string, unknown>) {
    const r = await call('POST', '/v1/key-requests', { body: { ...validRequest, ...extra } });
    expect(r.status).toBe(201);
    const { request } = (await r.json()) as { request: { id: string } };
    const a = await call('POST', `/v1/admin/key-requests/${request.id}/approve`, { token: ADMIN, body: {} });
    return (await a.json()) as { apiKey: string; app: { id: string; showcase: { optedIn: boolean } } };
  }
  const list = async () => ((await (await call('GET', '/v1/showcase')).json()) as { apps: Record<string, unknown>[] }).apps;

  it('shows only opted-in, admin-approved, active apps with recent usage — name, logo, link only', async () => {
    const yes = await approvedWith({ appName: 'Sard', showcase: true, logoUrl: 'https://example.com/sard.png' });
    expect(yes.app.showcase.optedIn).toBe(true);
    const no = await approvedWith({ appName: 'Quiet App' });
    expect(await list()).toEqual([]); // not approved yet

    expect((await call('POST', `/v1/admin/apps/${yes.app.id}/showcase`, { token: ADMIN, body: { show: true } })).status).toBe(200);
    expect(await list()).toEqual([]); // no usage yet

    await call('POST', '/v1/events', { token: yes.apiKey, body: { learnerId: 'u_1', type: 'mushaf.opened' } });
    const apps = await list();
    expect(apps).toEqual([{ name: 'Sard', logoUrl: 'https://example.com/sard.png', url: 'https://example.com' }]);

    // Admin cannot show an app whose owner did not opt in…
    expect((await call('POST', `/v1/admin/apps/${no.app.id}/showcase`, { token: ADMIN, body: { show: true } })).status).toBe(409);
    // …unless consent was recorded elsewhere.
    expect((await call('POST', `/v1/admin/apps/${no.app.id}/showcase`, { token: ADMIN, body: { show: true, consentRecorded: true } })).status).toBe(200);

    // Revoked keys disappear.
    await call('POST', `/v1/admin/apps/${yes.app.id}/revoke`, { token: ADMIN });
    expect(await list()).toEqual([]);
  });

  it('the owner can withdraw consent at any time', async () => {
    const a = await approvedWith({ appName: 'Sard', showcase: true });
    await call('POST', `/v1/admin/apps/${a.app.id}/showcase`, { token: ADMIN, body: { show: true } });
    await call('POST', '/v1/events', { token: a.apiKey, body: { learnerId: 'u_1', type: 'mushaf.opened' } });
    expect(await list()).toHaveLength(1);
    expect((await call('POST', '/v1/me/showcase', { token: a.apiKey, body: { optIn: false } })).status).toBe(200);
    expect(await list()).toEqual([]);
    // Opting back in still needs the admin again.
    await call('POST', '/v1/me/showcase', { token: a.apiKey, body: { optIn: true } });
    expect(await list()).toEqual([]);
  });

  it('validates showcase inputs', async () => {
    expect((await call('POST', '/v1/key-requests', { body: { ...validRequest, logoUrl: 'http://example.com/x.png' } })).status).toBe(400);
    expect((await call('POST', '/v1/key-requests', { body: { ...validRequest, logoUrl: 'javascript:alert(1)' } })).status).toBe(400);
    expect((await call('POST', '/v1/key-requests', { body: { ...validRequest, showcase: 'yes' } })).status).toBe(400);
    const a = await approvedWith({ showcase: true });
    expect((await call('POST', `/v1/admin/apps/${a.app.id}/showcase`, { token: ADMIN, body: { show: true, url: 'http://x.example' } })).status).toBe(400);
    expect((await call('POST', `/v1/admin/apps/${a.app.id}/showcase`, { token: ADMIN, body: {} })).status).toBe(400);
  });
});

describe('app routes', () => {
  it('rejects missing / unknown keys', async () => {
    expect((await call('GET', '/v1/me')).status).toBe(401);
    expect((await call('GET', '/v1/me', { token: 'mtn_live_' + 'A'.repeat(32) })).status).toBe(401);
  });

  it('full flow: events → progress → erase', async () => {
    const { apiKey } = await approvedKey('Africa/Cairo');
    const me = (await (await call('GET', '/v1/me', { token: apiKey })).json()) as { app: { timeZone: string } };
    expect(me.app.timeZone).toBe('Africa/Cairo');

    const r = await call('POST', '/v1/events', {
      token: apiKey,
      body: {
        events: [
          { learnerId: 'u_1', type: 'wird.set', wird: { amount: 5, unit: 'ayat' } },
          { learnerId: 'u_1', type: 'reading.completed', ref: '2:1-5', id: 'e1' },
          { learnerId: 'u_1', type: 'reading.completed', ref: '2:1-5', id: 'e1' },
          { learnerId: 'a@b.com', type: 'mushaf.opened' },
          { learnerId: 'u_2', type: 'reading.completed', ref: '2:999' },
        ],
      },
    });
    expect(r.status).toBe(200);
    const out = (await r.json()) as { results: { ok: boolean; recognitions?: { type: string }[]; error?: { code: string } }[]; accepted: number };
    expect(out.results.map((x) => x.ok)).toEqual([true, true, true, false, false]);
    expect(out.results[1].recognitions!.map((x) => x.type)).toContain('wird-kept');
    expect(out.results[2].recognitions).toEqual([]);
    expect(out.results[3].error!.code).toBe('invalid_learner_id');
    expect(out.results[4].error!.code).toBe('invalid_ref');
    expect(out.accepted).toBe(3);

    // single event form
    const single = await call('POST', '/v1/events', { token: apiKey, body: { learnerId: 'u_1', type: 'lesson.completed' } });
    expect(single.status).toBe(200);

    const p = await call('GET', '/v1/learners/u_1/progress?tz=Asia/Riyadh', { token: apiKey });
    const { progress } = (await p.json()) as { progress: { points: number; today: { wirdDone: boolean } } };
    expect(progress.today.wirdDone).toBe(true);
    expect(progress.points).toBe(1 + 10 + 2);
    expect((await call('GET', '/v1/learners/u_1/progress?tz=Bad/Zone', { token: apiKey })).status).toBe(400);
    expect((await call('GET', '/v1/learners/a%40b.com/progress', { token: apiKey })).status).toBe(400);

    expect((await call('DELETE', '/v1/learners/u_1', { token: apiKey })).status).toBe(204);
    const rows = env.DB.raw.prepare("SELECT * FROM learner_state WHERE learner_id = 'u_1'").all();
    expect(rows).toHaveLength(0);
  });

  it('keeps learners of different apps apart', async () => {
    const a = await approvedKey();
    const b = await approvedKey();
    await call('POST', '/v1/events', { token: a.apiKey, body: { learnerId: 'u_1', type: 'lesson.completed' } });
    const p = (await (await call('GET', '/v1/learners/u_1/progress', { token: b.apiKey })).json()) as { progress: { points: number } };
    expect(p.progress.points).toBe(0);
  });

  it('limits batch size, body size and per-minute budget', async () => {
    const { apiKey } = await approvedKey();
    const many = Array.from({ length: 51 }, () => ({ learnerId: 'u_1', type: 'mushaf.opened' }));
    expect((await call('POST', '/v1/events', { token: apiKey, body: { events: many } })).status).toBe(400);
    expect((await call('POST', '/v1/events', { token: apiKey, body: { events: [] } })).status).toBe(400);
    expect((await call('POST', '/v1/events', { token: apiKey, body: { timeZone: 'X/Y', events: [{ learnerId: 'u', type: 'mushaf.opened' }] } })).status).toBe(400);
    env.EVENTS_PER_MINUTE = '3';
    const ev = { events: [{ learnerId: 'u_1', type: 'mushaf.opened' }, { learnerId: 'u_1', type: 'mushaf.opened' }] };
    expect((await call('POST', '/v1/events', { token: apiKey, body: ev })).status).toBe(200);
    expect((await call('POST', '/v1/events', { token: apiKey, body: ev })).status).toBe(429);
  });

  it('concurrent writes to the same learner do not lose updates', async () => {
    const { apiKey } = await approvedKey();
    // Interleave: make the mock yield between read and write by firing many requests at once.
    const reqs = Array.from({ length: 12 }, (_, i) =>
      call('POST', '/v1/events', { token: apiKey, body: { learnerId: 'u_c', type: 'reading.completed', ref: `2:${i + 1}`, id: `c${i}` } }),
    );
    const res = await Promise.all(reqs);
    expect(res.every((r) => r.status === 200)).toBe(true);
    const p = (await (await call('GET', '/v1/learners/u_c/progress', { token: apiKey })).json()) as { progress: { today: { ayat: number } } };
    expect(p.progress.today.ayat).toBe(12);
  });

  it('retries on a compare-and-swap conflict instead of overwriting', async () => {
    const { apiKey, app } = await approvedKey();
    await call('POST', '/v1/events', { token: apiKey, body: { learnerId: 'u_x', type: 'reading.completed', ref: '2:1' } });
    // Simulate another isolate writing between our read and our write, exactly once.
    const realPrepare = env.DB.prepare.bind(env.DB);
    let injected = false;
    env.DB.prepare = (sql: string) => {
      const st = realPrepare(sql);
      if (!injected && sql.startsWith('SELECT state, version FROM learner_state')) {
        const origBind = st.bind.bind(st);
        st.bind = (...args: unknown[]) => {
          const bound = origBind(...args);
          const origFirst = bound.first.bind(bound);
          bound.first = (async () => {
            const row = await origFirst();
            injected = true;
            const other = JSON.parse((row as { state: string }).state);
            other.days[Object.keys(other.days)[0]].ayat += 100;
            env.DB.raw
              .prepare('UPDATE learner_state SET state = ?, version = version + 1 WHERE app_id = ? AND learner_id = ?')
              .run(JSON.stringify(other), app.id, 'u_x');
            return row;
          }) as typeof bound.first;
          return bound;
        };
      }
      return st;
    };
    const r = await call('POST', '/v1/events', { token: apiKey, body: { learnerId: 'u_x', type: 'reading.completed', ref: '2:2' } });
    expect(r.status).toBe(200);
    expect(injected).toBe(true);
    env.DB.prepare = realPrepare;
    const p = (await (await call('GET', '/v1/learners/u_x/progress', { token: apiKey })).json()) as { progress: { today: { ayat: number } } };
    expect(p.progress.today.ayat).toBe(1 + 100 + 1);
  });

  it('a failing learner does not fail or half-save the rest of the batch', async () => {
    const { apiKey } = await approvedKey();
    const realPrepare = env.DB.prepare.bind(env.DB);
    env.DB.prepare = (sql: string) => {
      const st = realPrepare(sql);
      if (sql.includes('UPDATE learner_state') || sql.includes('INSERT INTO learner_state')) {
        const origBind = st.bind.bind(st);
        st.bind = (...args: unknown[]) => {
          const bound = origBind(...args);
          if (args.includes('u_bad')) bound.run = (async () => { throw new Error('D1 down'); }) as typeof bound.run;
          return bound;
        };
      }
      return st;
    };
    const r = await call('POST', '/v1/events', {
      token: apiKey,
      body: { events: [{ learnerId: 'u_ok', type: 'lesson.completed' }, { learnerId: 'u_bad', type: 'lesson.completed' }] },
    });
    env.DB.prepare = realPrepare;
    expect(r.status).toBe(200);
    const out = (await r.json()) as { results: { ok: boolean; error?: { code: string } }[]; accepted: number };
    expect(out.results[0].ok).toBe(true);
    expect(out.results[1]).toMatchObject({ ok: false, error: { code: 'internal' } });
    expect(out.accepted).toBe(1);
  });

  it('requires JSON content type and refuses foreign origins on key requests', async () => {
    const text = await worker.fetch(
      new Request(BASE + '/v1/key-requests', { method: 'POST', headers: { 'content-type': 'text/plain', 'cf-connecting-ip': '1.2.3.4' }, body: JSON.stringify(validRequest) }),
      env,
      ctx,
    );
    expect(text.status).toBe(415);
    const foreign = await call('POST', '/v1/key-requests', { body: validRequest, headers: { origin: 'https://evil.example' } });
    expect(foreign.status).toBe(403);
    const allowed = await call('POST', '/v1/key-requests', { body: validRequest, headers: { origin: 'https://mutanafisoon.pages.dev' } });
    expect(allowed.status).toBe(201);
    const serverSide = await call('POST', '/v1/key-requests', { body: validRequest });
    expect(serverSide.status).toBe(201);
  });

  it('never sends the key to a plain-http webhook', async () => {
    const fetchSpy = vi.fn(async () => new Response('ok'));
    vi.stubGlobal('fetch', fetchSpy);
    env.NOTIFY_WEBHOOK_URL = 'http://n8n.local/webhook/x';
    env.WEBHOOK_INCLUDE_KEY = 'true';
    await approvedKey();
    await Promise.all(waits);
    const approved = fetchSpy.mock.calls.map((c) => JSON.parse((c as unknown as [string, RequestInit])[1].body as string)).find((p) => p.type === 'key_request.approved');
    expect(approved.apiKey).toBeUndefined();
  });

  it('webhook includes the key only when WEBHOOK_INCLUDE_KEY=true', async () => {
    const fetchSpy = vi.fn(async () => new Response('ok'));
    vi.stubGlobal('fetch', fetchSpy);
    env.NOTIFY_WEBHOOK_URL = 'https://n8n.example.com/webhook/x';
    const { apiKey } = await approvedKey();
    await Promise.all(waits);
    const approved = fetchSpy.mock.calls.map((c) => JSON.parse((c as unknown as [string, RequestInit])[1].body as string)).find((p) => p.type === 'key_request.approved');
    expect(approved.apiKey).toBeUndefined();
    expect(JSON.stringify(approved)).not.toContain(apiKey);
    env.WEBHOOK_INCLUDE_KEY = 'true';
    fetchSpy.mockClear();
    const second = await approvedKey();
    await Promise.all(waits);
    const p2 = fetchSpy.mock.calls.map((c) => JSON.parse((c as unknown as [string, RequestInit])[1].body as string)).find((p) => p.type === 'key_request.approved');
    expect(p2.apiKey).toBe(second.apiKey);
  });
});
