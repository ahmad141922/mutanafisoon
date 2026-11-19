import { describe, expect, it } from 'vitest';
import { sesSender, signV4 } from '../src/ses';

describe('SigV4', () => {
  it('matches the AWS test suite vector "get-vanilla"', async () => {
    const { authorization, amzDate } = await signV4({
      method: 'GET',
      host: 'example.amazonaws.com',
      path: '/',
      query: '',
      body: '',
      region: 'us-east-1',
      service: 'service',
      accessKeyId: 'AKIDEXAMPLE',
      secretAccessKey: 'wJalrXUtnFEMI/K7MDENG+bPxRfiCYEXAMPLEKEY',
      date: new Date('2015-08-30T12:36:00Z'),
    });
    expect(amzDate).toBe('20150830T123600Z');
    expect(authorization).toBe(
      'AWS4-HMAC-SHA256 Credential=AKIDEXAMPLE/20150830/us-east-1/service/aws4_request, SignedHeaders=host;x-amz-date, Signature=5fa00fa31553b73ebf1942676e86291e8372ff2a2260956d9b8aae1d763fbf31',
    );
  });
});

describe('sesSender', () => {
  it('posts a signed SES v2 SendEmail request and returns the MessageId', async () => {
    const calls: { url: string; init: RequestInit }[] = [];
    const fake = (async (url: string, init: RequestInit) => {
      calls.push({ url, init });
      return new Response(JSON.stringify({ MessageId: 'ses-123' }), { status: 200 });
    }) as unknown as typeof fetch;
    const s = sesSender({ region: 'eu-west-1', accessKeyId: 'AKIA_TEST', secretAccessKey: 'secret', fetch: fake });
    const r = await s.send({
      to: 'dev@example.com',
      from: { email: 'mutanafisoon@tajweedoo.com', name: 'متنافسون · Mutanafisoon' },
      subject: 'مفتاحك',
      text: 'نص',
      html: '<p>نص</p>',
      replyTo: 'owner@example.com',
    });
    expect(r.messageId).toBe('ses-123');
    expect(calls[0].url).toBe('https://email.eu-west-1.amazonaws.com/v2/email/outbound-emails');
    const h = calls[0].init.headers as Record<string, string>;
    expect(h.authorization).toMatch(/^AWS4-HMAC-SHA256 Credential=AKIA_TEST\/\d{8}\/eu-west-1\/ses\/aws4_request, SignedHeaders=host;x-amz-date, Signature=[0-9a-f]{64}$/);
    const body = JSON.parse(calls[0].init.body as string);
    expect(body.FromEmailAddress).toMatch(/^=\?UTF-8\?B\?.+\?= <mutanafisoon@tajweedoo\.com>$/);
    expect(body.Destination.ToAddresses).toEqual(['dev@example.com']);
    expect(body.ReplyToAddresses).toEqual(['owner@example.com']);
    expect(body.Content.Simple.Body.Html.Data).toBe('<p>نص</p>');
  });

  it('turns SES errors into coded errors', async () => {
    const fake = (async () =>
      new Response(JSON.stringify({ message: 'Email address is not verified.' }), {
        status: 400,
        headers: { 'x-amzn-ErrorType': 'MessageRejected:http://internal.amazon.com/coral/' },
      })) as unknown as typeof fetch;
    const s = sesSender({ region: 'eu-west-1', accessKeyId: 'a', secretAccessKey: 'b', fetch: fake });
    await expect(s.send({ to: 'x@example.com', from: 'a@tajweedoo.com', subject: 's', text: 't' })).rejects.toMatchObject({
      code: 'MessageRejected',
      message: 'Email address is not verified.',
    });
  });
});
