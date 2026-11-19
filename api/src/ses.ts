/**
 * Amazon SES (API v2) over HTTPS with AWS Signature Version 4, using WebCrypto only.
 * The IAM user only needs `ses:SendEmail` on the sending identity.
 */
import type { EmailBinding } from './email.js';

const enc = new TextEncoder();

function hex(buf: ArrayBuffer): string {
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

async function sha256Hex(data: string): Promise<string> {
  return hex(await crypto.subtle.digest('SHA-256', enc.encode(data)));
}

async function hmac(key: ArrayBuffer | Uint8Array, data: string): Promise<ArrayBuffer> {
  const k = await crypto.subtle.importKey('raw', key as BufferSource, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return crypto.subtle.sign('HMAC', k, enc.encode(data));
}

export interface SignInput {
  method: string;
  host: string;
  path: string;
  /** Already-canonical query string ('' when none). */
  query?: string;
  body: string;
  region: string;
  service: string;
  accessKeyId: string;
  secretAccessKey: string;
  /** Defaults to now. */
  date?: Date;
}

/** Returns the headers to send (host is implied by the URL). Signs `host;x-amz-date`. */
export async function signV4(i: SignInput): Promise<{ authorization: string; amzDate: string }> {
  const d = i.date ?? new Date();
  const amzDate = d.toISOString().replace(/[:-]|\.\d{3}/g, ''); // YYYYMMDDTHHMMSSZ
  const day = amzDate.slice(0, 8);
  const canonical = [
    i.method,
    i.path,
    i.query ?? '',
    `host:${i.host}\nx-amz-date:${amzDate}\n`,
    'host;x-amz-date',
    await sha256Hex(i.body),
  ].join('\n');
  const scope = `${day}/${i.region}/${i.service}/aws4_request`;
  const toSign = ['AWS4-HMAC-SHA256', amzDate, scope, await sha256Hex(canonical)].join('\n');
  let key = await hmac(enc.encode(`AWS4${i.secretAccessKey}`), day);
  key = await hmac(key, i.region);
  key = await hmac(key, i.service);
  key = await hmac(key, 'aws4_request');
  const signature = hex(await hmac(key, toSign));
  return {
    amzDate,
    authorization: `AWS4-HMAC-SHA256 Credential=${i.accessKeyId}/${scope}, SignedHeaders=host;x-amz-date, Signature=${signature}`,
  };
}

export interface SesConfig {
  region: string;
  accessKeyId: string;
  secretAccessKey: string;
  fetch?: typeof fetch;
}

/** An EmailBinding-compatible sender backed by SES. Errors carry `code` = the SES error type. */
export function sesSender(cfg: SesConfig): EmailBinding {
  const host = `email.${cfg.region}.amazonaws.com`;
  const path = '/v2/email/outbound-emails';
  const doFetch = cfg.fetch ?? fetch;
  return {
    async send(m) {
      const from = typeof m.from === 'string' ? m.from : `${encodeName(m.from.name)} <${m.from.email}>`;
      const replyTo = m.replyTo ? [typeof m.replyTo === 'string' ? m.replyTo : m.replyTo.email] : undefined;
      const body = JSON.stringify({
        FromEmailAddress: from,
        Destination: { ToAddresses: Array.isArray(m.to) ? m.to : [m.to] },
        ...(replyTo ? { ReplyToAddresses: replyTo } : {}),
        Content: {
          Simple: {
            Subject: { Data: m.subject, Charset: 'UTF-8' },
            Body: {
              ...(m.text ? { Text: { Data: m.text, Charset: 'UTF-8' } } : {}),
              ...(m.html ? { Html: { Data: m.html, Charset: 'UTF-8' } } : {}),
            },
          },
        },
      });
      const { authorization, amzDate } = await signV4({
        method: 'POST',
        host,
        path,
        body,
        region: cfg.region,
        service: 'ses',
        accessKeyId: cfg.accessKeyId,
        secretAccessKey: cfg.secretAccessKey,
      });
      const res = await doFetch(`https://${host}${path}`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-amz-date': amzDate, authorization },
        body,
      });
      const text = await res.text();
      let data: Record<string, unknown> = {};
      try {
        data = text ? (JSON.parse(text) as Record<string, unknown>) : {};
      } catch {
        /* non-JSON */
      }
      if (!res.ok) {
        const type =
          (res.headers.get('x-amzn-errortype') ?? '').split(':')[0] ||
          String(data.__type ?? '').split('#').pop() ||
          `HTTP_${res.status}`;
        throw Object.assign(new Error(String(data.message ?? data.Message ?? `SES ${res.status}`)), { code: type });
      }
      return { messageId: String(data.MessageId ?? '') };
    },
  };
}

/** RFC 2047 encoded-word for non-ASCII display names. */
function encodeName(name: string): string {
  if (/^[\x20-\x7e]*$/.test(name)) return `"${name.replace(/["\\]/g, '')}"`;
  const b64 = btoa(String.fromCharCode(...enc.encode(name)));
  return `=?UTF-8?B?${b64}?=`;
}
