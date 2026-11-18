export class HttpError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly headers: Record<string, string> = {},
  ) {
    super(message);
  }
}

export function json(body: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', ...headers },
  });
}

export function errorResponse(status: number, code: string, message: string, headers: Record<string, string> = {}): Response {
  return json({ error: { code, message } }, status, headers);
}

const enc = new TextEncoder();

export async function sha256Hex(text: string): Promise<string> {
  const buf = await crypto.subtle.digest('SHA-256', enc.encode(text));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** Constant-time comparison: hash both sides, then compare every byte. */
export async function safeEqual(a: string, b: string): Promise<boolean> {
  const [ha, hb] = await Promise.all([
    crypto.subtle.digest('SHA-256', enc.encode(a)),
    crypto.subtle.digest('SHA-256', enc.encode(b)),
  ]);
  const x = new Uint8Array(ha);
  const y = new Uint8Array(hb);
  let diff = 0;
  for (let i = 0; i < x.length; i++) diff |= x[i] ^ y[i];
  return diff === 0;
}

const B62 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';

/** Random base62 string (rejection sampling, no modulo bias). */
export function randomToken(length: number): string {
  let out = '';
  while (out.length < length) {
    const bytes = crypto.getRandomValues(new Uint8Array(length * 2));
    for (const b of bytes) {
      if (b < 248 && out.length < length) out += B62[b % 62];
    }
  }
  return out;
}

export function newApiKey(): { key: string; prefix: string } {
  const key = `mtn_live_${randomToken(32)}`;
  return { key, prefix: key.slice(0, 13) };
}

/**
 * Read a JSON body with a size cap. Requires Content-Type: application/json when a body is
 * present (blocks "simple" cross-site form/text POSTs that skip the CORS preflight).
 */
export async function readJson(req: Request, maxBytes: number, optional = false): Promise<unknown> {
  const len = Number(req.headers.get('content-length') ?? '0');
  if (len > maxBytes) throw new HttpError(413, 'payload_too_large', `Body must be ≤ ${maxBytes} bytes`);
  const text = await req.text();
  if (enc.encode(text).length > maxBytes) throw new HttpError(413, 'payload_too_large', `Body must be ≤ ${maxBytes} bytes`);
  if (!text.trim()) {
    if (optional) return null;
    throw new HttpError(400, 'invalid_json', 'Expected a JSON body');
  }
  const type = (req.headers.get('content-type') ?? '').split(';')[0].trim().toLowerCase();
  if (type !== 'application/json') {
    throw new HttpError(415, 'unsupported_media_type', 'Send Content-Type: application/json');
  }
  try {
    return JSON.parse(text);
  } catch {
    throw new HttpError(400, 'invalid_json', 'Body is not valid JSON');
  }
}

/** Trim and strip control characters; enforce length. */
export function cleanText(
  value: unknown,
  field: string,
  { min = 0, max, required = false }: { min?: number; max: number; required?: boolean },
): string | null {
  if (value === undefined || value === null || value === '') {
    if (required) throw new HttpError(400, 'invalid_field', `${field} is required`);
    return null;
  }
  if (typeof value !== 'string') throw new HttpError(400, 'invalid_field', `${field} must be a string`);
  // eslint-disable-next-line no-control-regex
  const v = value.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F‪-‮⁦-⁩]/g, '').trim();
  if (!v && required) throw new HttpError(400, 'invalid_field', `${field} is required`);
  if (v.length < min || v.length > max) {
    throw new HttpError(400, 'invalid_field', `${field} must be ${min}–${max} characters`);
  }
  return v || null;
}

const EMAIL = /^[^\s@<>()[\]\\,;:"]{1,64}@[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?(?:\.[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?)+$/;

export function isEmail(v: string): boolean {
  return v.length <= 254 && EMAIL.test(v);
}

export function isHttpUrl(v: string): boolean {
  try {
    const u = new URL(v);
    return (u.protocol === 'https:' || u.protocol === 'http:') && !!u.hostname && !u.username && !u.password;
  } catch {
    return false;
  }
}

export function utcDay(d = new Date()): string {
  return d.toISOString().slice(0, 10);
}
