import { expect, test } from 'bun:test';
import { apiUrl, listModels } from '../src/lib/api';
import { browserLanguage } from '../src/lib/language';
import { thinkingParams } from '../src/lib/thinking';
import { translate } from '../src/lib/translate';

test('browser locales resolve by language and Chinese script with a Simplified Chinese fallback', () => {
  expect(browserLanguage('en-GB')).toBe('en');
  expect(browserLanguage('zh-HK')).toBe('zh-TW');
  expect(browserLanguage('zh-Hans-HK')).toBe('zh-CN');
  expect(browserLanguage('zh-Hant')).toBe('zh-TW');
  expect(browserLanguage('it-IT')).toBe('zh-CN');
});

test('preserves custom API paths and query parameters without duplicating the endpoint', () => {
  const expected = 'https://example.org/proxy/v1/chat/completions?version=1';
  expect(apiUrl('https://example.org/proxy/v1/?version=1', 'chat/completions')).toBe(expected);
  expect(apiUrl(expected, 'chat/completions')).toBe(expected);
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
  const settings = { apiBase: server.url.href, apiKey: 'example', model: 'test-model', targetLanguage: 'zh-CN' } as const;
  expect(await translate(settings, 'Hello!')).toEqual({ text: '你好！', target: 'zh-CN' });
  expect(authorization!).toBe('Bearer example');
  expect(body).toMatchObject({
    model: settings.model,
    messages: [
      expect.objectContaining({ role: 'system', content: expect.stringContaining('Simplified Chinese') }),
      { role: 'user', content: 'Hello!' },
    ],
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
  const result = await translate({ apiBase: server.url.href, apiKey: '', model: 'local', targetLanguage: 'ja' }, 'Hello');
  expect(result).toEqual({ error: expect.stringContaining('没有返回译文') });
});

test('discovers models through the configured proxy and skips duplicate or unusable IDs', async () => {
  using server = Bun.serve({
    hostname: '127.0.0.1',
    port: 0,
    fetch(request) {
      if (request.headers.get('authorization') !== 'Bearer test') return new Response(null, { status: 401 });
      if (request.url !== server.url.href + 'proxy/v1/models?version=1') return new Response(null, { status: 404 });
      return Response.json({ data: [{ id: 'b' }, {}, { id: 'a' }, { id: 'a' }, { id: ' ' }] });
    },
  });
  const apiBase = server.url.href + 'proxy/v1/chat/completions/?version=1';
  expect(await listModels({ apiBase, apiKey: 'test' })).toEqual(['a', 'b']);
});

test('Bailian DeepSeek V4 defaults to direct translation and can opt into reasoning', () => {
  const settings = {
    apiBase: 'https://token-plan.cn-beijing.maas.aliyuncs.com/compatible-mode/v1',
    apiKey: '',
    model: 'deepseek-v4.1-flash-1017',
  };
  expect(thinkingParams(settings)).toEqual({ enable_thinking: false });
  expect(thinkingParams({ ...settings, thinking: 'low' })).toEqual({ enable_thinking: true, reasoning_effort: 'low' });
  expect(thinkingParams({ ...settings, thinking: 'default' })).toEqual({});
});

test('other compatible endpoints receive no thinking fields unless selected', () => {
  const settings = { apiBase: 'http://localhost:11434/v1', apiKey: '', model: 'local' };
  expect(thinkingParams(settings)).toEqual({});
  expect(thinkingParams({ ...settings, thinking: 'off' })).toEqual({ reasoning_effort: 'none' });
  expect(thinkingParams({ ...settings, thinking: 'medium' })).toEqual({ reasoning_effort: 'medium' });
});

test('single and batched context requests share one JSON protocol and prompt prefix', async () => {
  const messages: { content: string }[][] = [];
  using server = Bun.serve({
    hostname: '127.0.0.1',
    port: 0,
    async fetch(request) {
      const body = await request.json() as { messages: { content: string }[] };
      messages.push(body.messages);
      return Response.json({ choices: [{ message: { content: JSON.stringify([['p1', 'タイトル']]) } }] });
    },
  });
  const settings = { apiBase: server.url.href, apiKey: '', model: 'test-model', targetLanguage: 'ja' } as const;
  const context = 'Title\n\nFirst link\n\nSecond link';
  const texts = ['<a1>First link</a1>', '<strong>Second <a1>link</a1></strong>'];
  expect(await translate(settings, 'Title', context)).toEqual({ text: 'タイトル', target: 'ja' });
  await translate(settings, texts, context);
  expect(messages[0]![0]).toEqual(messages[1]![0]);
  expect(messages[0]![0]!.content).toContain('Japanese');
  for (const request of messages) {
    expect(request[1]!.content.startsWith(`<context>\n${context}\n</context>\n`)).toBe(true);
    expect(request[1]!.content).toContain('JSON array');
  }
  expect(messages[0]![1]!.content.endsWith(`Batch: ${JSON.stringify([['p1', 'Title']])}`)).toBe(true);
  expect(messages[1]![1]!.content.endsWith(`Batch: ${JSON.stringify([['p1', texts[0]], ['p2', texts[1]]])}`)).toBe(true);
});

test('single context requests retry without context on wrong IDs, malformed replies, or oversized dumps', async () => {
  const requests: { content: string }[][] = [];
  const replies = [
    JSON.stringify([['p2', '错段']]), '欢迎来到 LessWrong！',
    '[["p1","截断', '<h1><a1>欢迎来到 LessWrong！</a1></h1>',
    JSON.stringify([['p1', '长'.repeat(500)]]), '欢迎来到 LessWrong！',
  ];
  using server = Bun.serve({
    hostname: '127.0.0.1',
    port: 0,
    async fetch(request) {
      const body = await request.json() as { messages: { content: string }[] };
      requests.push(body.messages);
      return Response.json({ choices: [{ message: { content: replies.shift() } }] });
    },
  });
  const settings = { apiBase: server.url.href, apiKey: '', model: 'test', targetLanguage: 'zh-CN' } as const;
  const context = 'Welcome to LessWrong!\n\nBody text.';
  expect(await translate(settings, 'Welcome to LessWrong!', context)).toEqual({ text: '欢迎来到 LessWrong！', target: 'zh-CN' });
  expect(await translate(settings, '<h1><a1>Welcome to LessWrong!</a1></h1>', context)).toEqual({
    text: '<h1><a1>欢迎来到 LessWrong！</a1></h1>',
    target: 'zh-CN',
  });
  expect(await translate(settings, 'Welcome to LessWrong!', context)).toEqual({ text: '欢迎来到 LessWrong！', target: 'zh-CN' });
  expect(requests).toHaveLength(6);
  expect(requests[1]![1]!.content).toBe('Welcome to LessWrong!');
  expect(requests[3]![1]!.content).toBe('<h1><a1>Welcome to LessWrong!</a1></h1>');
  expect(requests[5]![1]!.content).toBe('Welcome to LessWrong!');
});
