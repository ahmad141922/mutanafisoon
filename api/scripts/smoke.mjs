// End-to-end smoke test against a running API (wrangler dev or deployed).
// Usage: node scripts/smoke.mjs <baseUrl> <adminToken>
// Flow: key request → approve → events → progress → erase → revoke.
const [base = 'http://127.0.0.1:8787', admin = process.env.ADMIN_TOKEN] = process.argv.slice(2);
if (!admin) {
  console.error('Pass the admin token as the 2nd argument or ADMIN_TOKEN env var');
  process.exit(2);
}
let failures = 0;
function check(name, cond, extra) {
  console.log(`${cond ? 'ok  ' : 'FAIL'} ${name}${cond ? '' : ' ' + JSON.stringify(extra)}`);
  if (!cond) failures++;
}
async function call(method, path, { body, token } = {}) {
  const headers = { 'content-type': 'application/json' };
  if (token) headers.authorization = `Bearer ${token}`;
  const r = await fetch(base + path, { method, headers, body: body ? JSON.stringify(body) : undefined });
  const text = await r.text();
  let data = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = text;
  }
  return { status: r.status, data, headers: r.headers };
}

const h = await call('GET', '/v1/health');
check('health', h.status === 200 && h.data.ok, h);
const b = await call('GET', '/v1/bisharat');
check('bisharat (17, cached 1h)', b.data?.bisharat?.length === 17 && /max-age=3600/.test(b.headers.get('cache-control') ?? ''), b.status);

const anon = await call('POST', '/v1/key-requests', { body: {} });
check('public key requests closed (or validated when open)', [400, 403].includes(anon.status), anon);
const kr = await call('POST', '/v1/key-requests', {
  token: admin,
  body: {
    name: 'Smoke Test',
    email: 'smoke@example.com',
    appName: 'Smoke App',
    platform: 'web',
    useCase: 'End-to-end smoke test of the API flow.',
    locale: 'en',
    website: '',
  },
});
check('key request created', kr.status === 201, kr);
const ap = await call('POST', `/v1/admin/key-requests/${kr.data.request.id}/approve`, { token: admin, body: { timeZone: 'Africa/Cairo' } });
check('approved, key shown once', ap.status === 201 && /^mtn_live_/.test(ap.data.apiKey), ap);
const key = ap.data.apiKey;

const me = await call('GET', '/v1/me', { token: key });
check('me', me.status === 200 && me.data.app.timeZone === 'Africa/Cairo', me);

const learner = `smoke_${Date.now()}`;
const ev = await call('POST', '/v1/events', {
  token: key,
  body: {
    events: [
      { learnerId: learner, type: 'wird.set', wird: { amount: 5, unit: 'ayat' } },
      { learnerId: learner, type: 'reading.completed', ref: '2:1-5', id: 'smoke-1' },
      { learnerId: learner, type: 'reading.completed', ref: '67' },
      { learnerId: learner, type: 'lesson.completed' },
    ],
  },
});
check('events accepted', ev.status === 200 && ev.data.accepted === 4, ev);
const kinds = ev.data.results.flatMap((r) => r.recognitions?.map((x) => x.type) ?? []);
check('recognitions include wird-kept, points, bishara', ['wird-kept', 'points', 'bishara'].every((k) => kinds.includes(k)), kinds);

const pr = await call('GET', `/v1/learners/${learner}/progress?tz=Africa/Cairo`, { token: key });
check('progress', pr.status === 200 && pr.data.progress.today.wirdDone === true && pr.data.progress.points === 13, pr.data);

const del = await call('DELETE', `/v1/learners/${learner}`, { token: key });
check('erase', del.status === 204, del);
const pr2 = await call('GET', `/v1/learners/${learner}/progress`, { token: key });
check('erased learner is empty', pr2.data?.progress?.points === 0, pr2.data);

const apps = await call('GET', '/v1/admin/apps', { token: admin });
const mine = apps.data?.apps?.find((a) => a.id === ap.data.app.id);
check('admin apps lists usage', mine && mine.eventsTotal >= 4, mine);
const rv = await call('POST', `/v1/admin/apps/${ap.data.app.id}/revoke`, { token: admin });
check('revoke', rv.status === 200 && rv.data.app.active === false, rv);
const me2 = await call('GET', '/v1/me', { token: key });
check('revoked key refused', me2.status === 403, me2);

console.log(failures ? `\n${failures} check(s) failed` : '\nAll checks passed');
process.exit(failures ? 1 : 0);
