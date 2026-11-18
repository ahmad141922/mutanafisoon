import { describe, expect, it } from 'vitest';
import { MutanafisoonApiError, createClient } from '../src/index';

function fakeFetch(handler: (url: string, init: RequestInit) => Response | Promise<Response>) {
  const calls: { url: string; init: RequestInit }[] = [];
  const f = (async (url: string, init: RequestInit) => {
    calls.push({ url, init });
    return handler(url, init);
  }) as unknown as typeof fetch;
  return { f, calls };
}
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

describe('createClient', () => {
  it('validates options', () => {
    expect(() => createClient({ baseUrl: 'ftp://x', apiKey: 'mtn_live_x' })).toThrow();
    expect(() => createClient({ baseUrl: 'https://x', apiKey: 'sk_x' })).toThrow();
  });

  it('posts events with the bearer key and returns per-event results', async () => {
    const { f, calls } = fakeFetch(() => json({ results: [{ ok: true, index: 0, recognitions: [] }] }));
    const c = createClient({ baseUrl: 'https://api.test/', apiKey: 'mtn_live_abc', fetch: f });
    const r = await c.track({ learnerId: 'u_1', type: 'mushaf.opened', at: new Date('2026-11-02T10:00:00Z') }, { timeZone: 'Africa/Cairo' });
    expect(r).toEqual([{ ok: true, index: 0, recognitions: [] }]);
    expect(calls[0].url).toBe('https://api.test/v1/events');
    expect(calls[0].init.method).toBe('POST');
    expect((calls[0].init.headers as Record<string, string>).authorization).toBe('Bearer mtn_live_abc');
    const body = JSON.parse(calls[0].init.body as string);
    expect(body).toEqual({ timeZone: 'Africa/Cairo', events: [{ learnerId: 'u_1', type: 'mushaf.opened', at: '2026-11-02T10:00:00.000Z' }] });
  });

  it('encodes learner ids and time zones in URLs', async () => {
    const { f, calls } = fakeFetch((url, init) =>
      init.method === 'DELETE' ? new Response(null, { status: 204 }) : json({ progress: { points: 3 } }),
    );
    const c = createClient({ baseUrl: 'https://api.test', apiKey: 'mtn_live_abc', fetch: f });
    expect((await c.progress('app:1', { timeZone: 'Asia/Riyadh' })).points).toBe(3);
    expect(calls[0].url).toBe('https://api.test/v1/learners/app%3A1/progress?tz=Asia%2FRiyadh');
    await c.erase('app:1');
    expect(calls[1].init.method).toBe('DELETE');
  });

  it('fetches public bisharat without the key', async () => {
    const { f, calls } = fakeFetch(() => json({ bisharat: [{ id: 'harf' }] }));
    const c = createClient({ baseUrl: 'https://api.test', apiKey: 'mtn_live_abc', fetch: f });
    expect(await c.bisharat()).toEqual([{ id: 'harf' }]);
    expect((calls[0].init.headers as Record<string, string>).authorization).toBeUndefined();
  });

  it('turns API errors into MutanafisoonApiError', async () => {
    const { f } = fakeFetch(() => json({ error: { code: 'unauthorized', message: 'Bad key' } }, 401));
    const c = createClient({ baseUrl: 'https://api.test', apiKey: 'mtn_live_abc', fetch: f });
    const err = await c.me().catch((e) => e);
    expect(err).toBeInstanceOf(MutanafisoonApiError);
    expect(err).toMatchObject({ status: 401, code: 'unauthorized', message: 'Bad key' });
  });

  it('reports network failures', async () => {
    const { f } = fakeFetch(() => {
      throw new TypeError('fetch failed');
    });
    const c = createClient({ baseUrl: 'https://api.test', apiKey: 'mtn_live_abc', fetch: f });
    await expect(c.me()).rejects.toMatchObject({ code: 'network_error', status: 0 });
  });
});
