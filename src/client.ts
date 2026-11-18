/** Thin client for the hosted Mutanafisoon API (server-side use: keep the key secret). */
import type { Bishara, MutanafisoonEvent, Progress, Recognition } from './types.js';

export interface ClientOptions {
  /** e.g. "https://mutanafisoon.example.workers.dev" */
  baseUrl: string;
  /** "mtn_live_…" — never ship it inside a public web page or mobile bundle. */
  apiKey: string;
  fetch?: typeof fetch;
  /** Default 15000 ms. */
  timeoutMs?: number;
}

export type TrackResult =
  | { ok: true; index: number; recognitions: Recognition[] }
  | { ok: false; index: number; error: { code: string; message: string } };

export interface MutanafisoonClient {
  track(events: MutanafisoonEvent | MutanafisoonEvent[], opts?: { timeZone?: string }): Promise<TrackResult[]>;
  progress(learnerId: string, opts?: { timeZone?: string }): Promise<Progress>;
  erase(learnerId: string): Promise<void>;
  me(): Promise<{ app: { id: string; name: string; timeZone: string; keyPrefix: string } }>;
  bisharat(): Promise<Bishara[]>;
}

export class MutanafisoonApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = 'MutanafisoonApiError';
  }
}

export function createClient(options: ClientOptions): MutanafisoonClient {
  if (!options || typeof options.baseUrl !== 'string' || !/^https?:\/\//.test(options.baseUrl)) {
    throw new TypeError('createClient: baseUrl must be an http(s) URL');
  }
  if (typeof options.apiKey !== 'string' || !options.apiKey.startsWith('mtn_')) {
    throw new TypeError('createClient: apiKey must start with "mtn_"');
  }
  const base = options.baseUrl.replace(/\/+$/, '');
  const doFetch = options.fetch ?? globalThis.fetch?.bind(globalThis);
  if (!doFetch) throw new TypeError('createClient: no fetch available; pass options.fetch');
  const timeoutMs = options.timeoutMs ?? 15_000;

  async function call<T>(method: string, path: string, body?: unknown, auth = true): Promise<T> {
    const headers: Record<string, string> = { accept: 'application/json' };
    if (auth) headers.authorization = `Bearer ${options.apiKey}`;
    if (body !== undefined) headers['content-type'] = 'application/json';
    const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : undefined;
    const timer = ctrl ? setTimeout(() => ctrl.abort(), timeoutMs) : undefined;
    let res: Response;
    try {
      res = await doFetch(base + path, {
        method,
        headers,
        body: body === undefined ? undefined : JSON.stringify(body),
        signal: ctrl?.signal,
      });
    } catch (err) {
      throw new MutanafisoonApiError(0, 'network_error', (err as Error)?.message ?? 'Network error');
    } finally {
      if (timer) clearTimeout(timer);
    }
    if (res.status === 204) return undefined as T;
    let data: unknown = null;
    try {
      data = await res.json();
    } catch {
      /* non-JSON */
    }
    if (!res.ok) {
      const e = (data as { error?: { code?: string; message?: string } } | null)?.error;
      throw new MutanafisoonApiError(res.status, e?.code ?? 'http_error', e?.message ?? `HTTP ${res.status}`);
    }
    return data as T;
  }

  const enc = encodeURIComponent;
  return {
    async track(events, opts) {
      const list = Array.isArray(events) ? events : [events];
      const r = await call<{ results: TrackResult[] }>('POST', '/v1/events', {
        timeZone: opts?.timeZone,
        events: list.map((e) => (e.at instanceof Date ? { ...e, at: e.at.toISOString() } : e)),
      });
      return r.results;
    },
    async progress(learnerId, opts) {
      const q = opts?.timeZone ? `?tz=${enc(opts.timeZone)}` : '';
      const r = await call<{ progress: Progress }>('GET', `/v1/learners/${enc(learnerId)}/progress${q}`);
      return r.progress;
    },
    async erase(learnerId) {
      await call<unknown>('DELETE', `/v1/learners/${enc(learnerId)}`);
    },
    me() {
      return call('GET', '/v1/me');
    },
    async bisharat() {
      const r = await call<{ bisharat: Bishara[] }>('GET', '/v1/bisharat', undefined, false);
      return r.bisharat;
    },
  };
}
