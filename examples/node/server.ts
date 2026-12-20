/**
 * Node server that keeps the API key secret and forwards learner events to your Mutanafisoon API (see docs/API.md).
 * Your mobile/web app talks to THIS server (with your own auth); never ship the mtn_live_ key.
 *
 *   MTN_API=https://<worker>.workers.dev MTN_KEY=mtn_live_… node --experimental-strip-types examples/node/server.ts
 *
 *   POST /reading   { "userId": "...", "ref": "67" }
 *   GET  /progress?userId=...
 *   DELETE /me?userId=...
 */
import { createHash } from 'node:crypto';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { createClient, MutanafisoonApiError } from '../../src/client.js';

const client = createClient({ baseUrl: process.env.MTN_API ?? '', apiKey: process.env.MTN_KEY ?? '' });

/** Derive a stable pseudonymous learner id from your own user id (never send emails/phones). */
export function learnerIdFor(userId: string, salt = process.env.MTN_SALT ?? 'change-me'): string {
  return 'u_' + createHash('sha256').update(`${salt}:${userId}`).digest('hex').slice(0, 24);
}

async function body(req: IncomingMessage): Promise<Record<string, unknown>> {
  let text = '';
  for await (const chunk of req) {
    text += chunk;
    if (text.length > 16_384) throw new Error('too large');
  }
  return text ? (JSON.parse(text) as Record<string, unknown>) : {};
}

function send(res: ServerResponse, status: number, data: unknown) {
  res.writeHead(status, { 'content-type': 'application/json' });
  res.end(JSON.stringify(data));
}

export const server = createServer(async (req, res) => {
  const url = new URL(req.url ?? '/', 'http://localhost');
  try {
    // TODO: authenticate your user here (session, JWT…) and take userId from it, not from the request.
    if (req.method === 'POST' && url.pathname === '/reading') {
      const b = await body(req);
      const results = await client.track({
        learnerId: learnerIdFor(String(b.userId)),
        type: 'reading.completed',
        ref: typeof b.ref === 'string' ? b.ref : undefined,
        id: typeof b.eventId === 'string' ? b.eventId : undefined,
      });
      return send(res, 200, results[0]);
    }
    if (req.method === 'GET' && url.pathname === '/progress') {
      return send(res, 200, await client.progress(learnerIdFor(url.searchParams.get('userId') ?? '')));
    }
    if (req.method === 'DELETE' && url.pathname === '/me') {
      await client.erase(learnerIdFor(url.searchParams.get('userId') ?? ''));
      return send(res, 204, null);
    }
    send(res, 404, { error: 'not found' });
  } catch (e) {
    const status = e instanceof MutanafisoonApiError && e.status ? e.status : 500;
    send(res, status, { error: (e as Error).message });
  }
});

if (process.argv[1]?.endsWith('server.ts')) {
  server.listen(Number(process.env.PORT ?? 3000), () => console.log('listening'));
}
