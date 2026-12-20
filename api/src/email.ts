/**
 * Transactional email through the Cloudflare Email Service `send_email` binding.
 * Every attempt is written to `email_log`, so the admin can see what was sent and what failed.
 */
import type { D1Database } from './d1.js';
import { sesSender } from './ses.js';

/** Minimal shape of the `send_email` binding used here. */
export interface EmailBinding {
  send(message: {
    to: string | string[];
    from: string | { email: string; name: string };
    subject: string;
    html?: string;
    text?: string;
    replyTo?: string | { email: string; name: string };
  }): Promise<{ messageId: string }>;
}

export type EmailKind = 'admin_new_request' | 'key_approved' | 'request_rejected';
export type EmailStatus = 'sent' | 'failed' | 'not_configured';

export interface EmailEnv {
  DB: D1Database;
  EMAIL?: EmailBinding;
  /** Sender on a domain onboarded to Email Sending (default mutanafisoon@tajweedoo.com). */
  EMAIL_FROM?: string;
  /** Where new-request notifications go (secret). */
  ADMIN_EMAIL?: string;
  /** Public landing URL used in links (default https://mutanafisoon.tajweedoo.com). */
  PUBLIC_URL?: string;
  /** Public API URL shown to developers (default https://mutanafisoon-api.tajweedoo.com). */
  API_URL?: string;
  /** Amazon SES: region (var) and IAM credentials (secrets). Used when EMAIL is not bound. */
  AWS_SES_REGION?: string;
  AWS_ACCESS_KEY_ID?: string;
  AWS_SECRET_ACCESS_KEY?: string;
}

/** Cloudflare's binding wins; otherwise Amazon SES when its credentials are set. */
function senderFor(env: EmailEnv): EmailBinding | null {
  if (env.EMAIL) return env.EMAIL;
  if (env.AWS_SES_REGION && env.AWS_ACCESS_KEY_ID && env.AWS_SECRET_ACCESS_KEY) {
    return sesSender({ region: env.AWS_SES_REGION, accessKeyId: env.AWS_ACCESS_KEY_ID, secretAccessKey: env.AWS_SECRET_ACCESS_KEY });
  }
  return null;
}

export interface EmailOutcome {
  status: EmailStatus;
  messageId?: string;
  errorCode?: string;
}

interface Mail {
  kind: EmailKind;
  requestId: string | null;
  to: string;
  /** What goes in the log's recipient column. */
  logRecipient: string;
  subject: string;
  text: string;
  html: string;
}

export function esc(s: unknown): string {
  return String(s ?? '').replace(/[&<>"']/g, (c) =>
    c === '&' ? '&amp;' : c === '<' ? '&lt;' : c === '>' ? '&gt;' : c === '"' ? '&quot;' : '&#39;',
  );
}

const publicUrl = (env: EmailEnv) => (env.PUBLIC_URL || 'https://mutanafisoon.tajweedoo.com').replace(/\/+$/, '');
const apiUrl = (env: EmailEnv) => (env.API_URL || 'https://mutanafisoon-api.tajweedoo.com').replace(/\/+$/, '');

function layout(dir: 'rtl' | 'ltr', body: string): string {
  const align = dir === 'rtl' ? 'right' : 'left';
  return `<!doctype html><html dir="${dir}"><body style="margin:0;background:#f4f1e8;padding:24px;font-family:Cairo,Tahoma,Arial,sans-serif;color:#0b1226;direction:${dir};text-align:${align}">
<div style="max-width:560px;margin:0 auto;background:#ffffff;border-radius:12px;padding:24px;line-height:1.8">
<div style="font-weight:800;font-size:20px;margin-bottom:12px">متنافسون <span style="font-weight:400;font-size:13px;color:#5b6478">Mutanafisoon</span></div>
${body}
<p style="color:#5b6478;font-size:12px;margin-top:24px">${dir === 'rtl' ? 'إحدى مشاريع' : 'A project of'} Tajweedoo</p>
</div></body></html>`;
}

async function log(env: EmailEnv, mail: Mail, out: EmailOutcome): Promise<void> {
  try {
    await env.DB.prepare(
      `INSERT INTO email_log (id, created_at, kind, request_id, recipient, status, message_id, error_code)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    )
      .bind(crypto.randomUUID(), new Date().toISOString(), mail.kind, mail.requestId, mail.logRecipient, out.status, out.messageId ?? null, out.errorCode ?? null)
      .run();
  } catch (err) {
    console.error('email_log insert failed', err);
  }
}

async function deliver(env: EmailEnv, mail: Mail): Promise<EmailOutcome> {
  let out: EmailOutcome;
  const sender = senderFor(env);
  if (!sender) {
    out = { status: 'not_configured', errorCode: 'NO_BINDING' };
  } else {
    try {
      const res = await sender.send({
        to: mail.to,
        from: { email: env.EMAIL_FROM || 'mutanafisoon@tajweedoo.com', name: 'متنافسون · Mutanafisoon' },
        subject: mail.subject,
        text: mail.text,
        html: mail.html,
        ...(env.ADMIN_EMAIL && mail.kind !== 'admin_new_request' ? { replyTo: env.ADMIN_EMAIL } : {}),
      });
      out = { status: 'sent', messageId: res?.messageId };
    } catch (err) {
      const e = err as { code?: string; name?: string; message?: string };
      out = { status: 'failed', errorCode: e?.code ?? (err instanceof TypeError ? 'TYPE_ERROR' : 'UNKNOWN') };
      console.error('email send failed', mail.kind, out.errorCode, e?.message);
    }
  }
  await log(env, mail, out);
  return out;
}

export interface RequestInfo {
  id: string;
  name: string;
  email: string;
  organization?: string | null;
  appName: string;
  appUrl?: string | null;
  platform: string;
  usersEstimate?: string | null;
  useCase: string;
  locale: 'ar' | 'en';
  showcase?: boolean;
}

/** Tell the admin a new key request arrived. */
export async function notifyAdminNewRequest(env: EmailEnv, r: RequestInfo): Promise<EmailOutcome | null> {
  if (!env.ADMIN_EMAIL) return null;
  const admin = `${publicUrl(env)}/admin`;
  const rows: [string, unknown][] = [
    ['الاسم', r.name],
    ['البريد', r.email],
    ['الجهة', r.organization || '—'],
    ['التطبيق', r.appName],
    ['الرابط', r.appUrl || '—'],
    ['المنصة', r.platform],
    ['المستخدمون', r.usersEstimate || '—'],
    ['يظهر في القسم', r.showcase ? 'نعم' : 'لا'],
  ];
  const text =
    `طلب مفتاح جديد لـ«${r.appName}»\n\n` +
    rows.map(([k, v]) => `${k}: ${v}`).join('\n') +
    `\n\nكيف سيستعمله:\n${r.useCase}\n\nراجعه من لوحة الإدارة: ${admin}`;
  const html = layout(
    'rtl',
    `<p>طلب مفتاح جديد لـ«<b>${esc(r.appName)}</b>».</p>
<table style="border-collapse:collapse;font-size:14px">${rows
      .map(([k, v]) => `<tr><td style="padding:4px 0 4px 12px;color:#5b6478">${esc(k)}</td><td style="padding:4px 0">${esc(v)}</td></tr>`)
      .join('')}</table>
<p style="white-space:pre-wrap;background:#f4f1e8;border-radius:8px;padding:12px">${esc(r.useCase)}</p>
<p><a href="${esc(admin)}" style="background:#ffab1a;color:#0b1226;padding:10px 18px;border-radius:8px;text-decoration:none;font-weight:700">افتح لوحة الإدارة</a></p>`,
  );
  return deliver(env, {
    kind: 'admin_new_request',
    requestId: r.id,
    to: env.ADMIN_EMAIL,
    logRecipient: 'admin',
    subject: `طلب مفتاح جديد: ${r.appName}`,
    text,
    html,
  });
}

/** Send the developer their new key (the only other place it is shown is the admin panel, once). */
export async function sendKeyApproved(
  env: EmailEnv,
  r: { id: string; name: string; email: string; appName: string; locale: string },
  apiKey: string,
  timeZone: string,
): Promise<EmailOutcome> {
  const api = apiUrl(env);
  const docs = `${publicUrl(env)}/#integrate`;
  const curl = `curl -X POST ${api}/v1/events \\\n  -H "Authorization: Bearer ${apiKey}" \\\n  -H "Content-Type: application/json" \\\n  -d '{"events":[{"learnerId":"u_test1","type":"mushaf.opened","id":"first-1"}]}'`;
  const en = r.locale === 'en';
  const subject = en ? `Your Mutanafisoon API key for ${r.appName}` : `مفتاح متنافسون لتطبيق ${r.appName}`;
  const text = en
    ? `Hello ${r.name},\n\nYour request for "${r.appName}" is approved. Your API key:\n\n${apiKey}\n\nKeep it on your server only — never inside a web page or a mobile app. We store only its fingerprint and cannot show it again.\n\nAPI: ${api}\nDefault time zone: ${timeZone}\nIntegration guide: ${docs}\n\nFirst request:\n${curl}\n\nReply to this email with any question.`
    : `السلام عليكم ${r.name}،\n\nتمت الموافقة على طلب «${r.appName}». هذا مفتاحك:\n\n${apiKey}\n\nأبقِه على خادمك فقط، ولا تضعه في صفحة ويب أو داخل تطبيق الجوال. لا نحفظ منه إلا بصمته، ولا نستطيع عرضه مرة أخرى.\n\nالواجهة: ${api}\nالمنطقة الزمنية الافتراضية: ${timeZone}\nدليل التضمين: ${docs}\n\nأول طلب:\n${curl}\n\nرُدّ على هذه الرسالة بأي سؤال.`;
  const dir = en ? 'ltr' : 'rtl';
  const html = layout(
    dir,
    `<p>${en ? `Hello ${esc(r.name)},` : `السلام عليكم ${esc(r.name)}،`}</p>
<p>${en ? `Your request for <b>${esc(r.appName)}</b> is approved. Your API key:` : `تمت الموافقة على طلب «<b>${esc(r.appName)}</b>». هذا مفتاحك:`}</p>
<p dir="ltr" style="font-family:Consolas,Menlo,monospace;font-size:14px;background:#0b1226;color:#ffe094;border-radius:8px;padding:12px;word-break:break-all;text-align:left">${esc(apiKey)}</p>
<p style="background:#fff4e0;border-radius:8px;padding:10px">${en ? 'Keep it on your server only — never inside a web page or a mobile app. We store only its fingerprint and cannot show it again.' : 'أبقِه على خادمك فقط، ولا تضعه في صفحة ويب أو داخل تطبيق الجوال. لا نحفظ منه إلا بصمته، ولا نستطيع عرضه مرة أخرى.'}</p>
<p>${en ? 'API' : 'الواجهة'}: <span dir="ltr">${esc(api)}</span><br>${en ? 'Default time zone' : 'المنطقة الزمنية الافتراضية'}: <span dir="ltr">${esc(timeZone)}</span></p>
<pre dir="ltr" style="text-align:left;font-size:12px;background:#f4f1e8;border-radius:8px;padding:12px;white-space:pre-wrap;word-break:break-all">${esc(curl)}</pre>
<p><a href="${esc(docs)}" style="background:#ffab1a;color:#0b1226;padding:10px 18px;border-radius:8px;text-decoration:none;font-weight:700">${en ? 'Integration guide' : 'دليل التضمين'}</a></p>
<p style="color:#5b6478">${en ? 'Reply to this email with any question.' : 'رُدّ على هذه الرسالة بأي سؤال.'}</p>`,
  );
  return deliver(env, { kind: 'key_approved', requestId: r.id, to: r.email, logRecipient: r.email, subject, text, html });
}

/** Let the developer know their request was not accepted. */
const REPO_URL = 'https://github.com/ahmad141922/mutanafisoon';

export async function sendRequestRejected(
  env: EmailEnv,
  r: { id: string; name: string; email: string; appName: string; locale: string },
): Promise<EmailOutcome> {
  const en = r.locale === 'en';
  const subject = en ? `About your Mutanafisoon request for ${r.appName}` : `بخصوص طلبك لتطبيق ${r.appName}`;
  const text = en
    ? `Hello ${r.name},\n\nThank you for your interest in Mutanafisoon. We could not issue a hosted API key for "${r.appName}" at this stage.\n\nYou can still use Mutanafisoon: the package is open source, runs inside your app and needs no key:\n${REPO_URL}\n\nYou are welcome to reply to this email to tell us more about your app.`
    : `السلام عليكم ${r.name}،\n\nشكرًا لاهتمامك بمتنافسون. لم نتمكن من إصدار مفتاح للواجهة المستضافة لتطبيق «${r.appName}» في هذه المرحلة.\n\nويمكنك مع ذلك أن تستعمل «متنافسون»؛ فالحزمة مفتوحة المصدر، وتعمل داخل تطبيقك بلا مفتاح:\n${REPO_URL}\n\nويسعدنا أن تردّ على هذه الرسالة وتخبرنا أكثر عن تطبيقك.`;
  const html = layout(en ? 'ltr' : 'rtl', text.split('\n\n').map((p) => `<p>${esc(p).replace(REPO_URL, `<br><a href="${REPO_URL}" dir="ltr">${REPO_URL}</a>`)}</p>`).join(''));
  return deliver(env, { kind: 'request_rejected', requestId: r.id, to: r.email, logRecipient: r.email, subject, text, html });
}
