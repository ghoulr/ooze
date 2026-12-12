import { expect, test } from 'bun:test';
import { completionUrl, translate } from '../src/lib/translate';

test('preserves custom API paths and query parameters without duplicating the endpoint', () => {
  const expected = 'https://example.org/proxy/v1/chat/completions?version=1';
  expect(completionUrl('https://example.org/proxy/v1/?version=1')).toBe(expected);
  expect(completionUrl(expected)).toBe(expected);
});

test('sends the selection as user content and returns only the translated text', async () => {
  let body: unknown;
  let authorization: string | null;
  using server = Bun.serve({
    hostname: '127.0.0.1',
    port: 0,
    async fetch(request) {
      authorization = request.headers.get('authorization');
      body = await request.json();
      return Response.json({ choices: [{ message: { content: '  你好！\n' } }] });
    },
  });
  const settings = { apiBase: server.url.href, apiKey: 'example', model: 'test-model' };
  expect(await translate(settings, 'Hello!')).toEqual({ text: '你好！' });
  expect(authorization!).toBe('Bearer example');
  expect(body).toMatchObject({
    model: settings.model,
    messages: [expect.objectContaining({ role: 'system' }), { role: 'user', content: 'Hello!' }],
  });
});

test('a keyless API returning an empty completion reports a failure', async () => {
  using server = Bun.serve({
    hostname: '127.0.0.1',
    port: 0,
    fetch(request) {
      if (request.headers.has('authorization')) return new Response(null, { status: 401 });
      return Response.json({ choices: [] });
    },
  });
  const result = await translate({ apiBase: server.url.href, apiKey: '', model: 'local' }, 'Hello');
  expect(result).toEqual({ error: expect.stringContaining('没有返回译文') });
});
