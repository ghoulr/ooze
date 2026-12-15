import { expect, test } from 'bun:test';
import { parseHTML } from 'linkedom';
import { createPageTranslator, type NoticeAction, type PageCacheBridge } from '../src/lib/page';
import type { Translation } from '../src/lib/translate';

function reader(html: string) {
  const { document } = parseHTML(`<html><head></head><body><main>${html}</main></body></html>`);
  Object.defineProperty(document, 'URL', { value: 'https://example.org/article' });
  for (const node of document.querySelectorAll<HTMLElement>('*')) node.checkVisibility = () => !node.hidden;
  const page = createPageTranslator(document, () => {});
  const context = (selector: string) => page.selectionContext(document.querySelector(selector)!.firstChild);
  return { document, page, context };
}

test('selection uses its article group before page translation and after restoring the original', () => {
  const first = 'We studied the river bank. '.repeat(592).trim();
  const last = 'The bank here is a financial institution.';
  const { page, context } = reader(`<nav>Menu</nav><article><p>${first}</p><p>The <b>bank</b> here is a financial institution.</p></article>`);
  expect(context('b')).toBe(last);
  expect(context('nav')).toBe(first);
  page.clear();
  expect(context('b')).toBe(last);
});

test('Chinese paragraphs stay in the source when translating to other languages', () => {
  const text = '今天我们沿着河岸散步，看到了一座石桥。';
  const { context } = reader(`<p>${text}</p>`);
  expect(context('p')).toBe(text);
});

test('selections in a shared inline container use the visible text of their own group', () => {
  const first = 'We studied the river bank. '.repeat(592).trim();
  const { document, context } = reader(`<font>${first}<br> \n<br>
    The <b>bank</b> <span hidden>private</span>here is a financial
    institution.<br>It opens at noon.</font>`);
  const original = document.body.innerHTML;
  expect(context('font')).toBe(first);
  expect(context('b')).toBe('The bank here is a financial institution.\nIt opens at noon.');
  expect(document.body.innerHTML).toBe(original);
  document.querySelector('b')!.textContent = 'branch';
  expect(context('b')).toStartWith('The branch here');
});

test('selections stop using the old article when its content changes or disappears', () => {
  const { document, context } = reader('<nav>Menu</nav><p>We walked along the river bank.</p><p>It was a warm day.</p>');
  expect(context('p')).toBe('We walked along the river bank.\n\nIt was a warm day.');
  document.querySelector('p')!.textContent = 'We went to the bank for a loan.';
  expect(context('p')).toBe('We went to the bank for a loan.\n\nIt was a warm day.');
  document.querySelectorAll('p').forEach(node => node.remove());
  expect(context('nav')).toBe('');
});

test('skips overflowing single-line ellipsis previews while keeping non-overflowing text', () => {
  const { document, context } = reader(
    '<article><p>Main article prose that belongs in the reading view.</p>'
    + '<div class="collapsed">Collapsed preview text that overflows horizontally.</div>'
    + '<div class="short">Short note that fits on one line.</div></article>',
  );
  const collapsed = document.querySelector<HTMLElement>('.collapsed')!;
  const short = document.querySelector<HTMLElement>('.short')!;
  Object.defineProperties(collapsed, { scrollWidth: { value: 900 }, clientWidth: { value: 300 } });
  Object.defineProperties(short, { scrollWidth: { value: 200 }, clientWidth: { value: 300 } });
  Object.defineProperty(document.defaultView, 'getComputedStyle', {
    value: (el: HTMLElement) => el === collapsed || el === short
      ? { whiteSpace: 'nowrap', textOverflow: 'ellipsis' }
      : { whiteSpace: 'normal', textOverflow: 'clip' },
  });
  expect(context('p')).toBe('Main article prose that belongs in the reading view.\n\nShort note that fits on one line.');
});

test('reuses cached page translations, fills newly added paragraphs, and retranslates on demand', async () => {
  const { document } = parseHTML(
    '<html><head></head><body><main><article>'
    + '<p>First paragraph of the article.</p>'
    + '<p>Second paragraph of the article.</p>'
    + '</article></main></body></html>',
  );
  Object.defineProperty(document, 'URL', { value: 'https://example.org/post#intro', configurable: true });
  for (const node of document.querySelectorAll<HTMLElement>('*')) node.checkVisibility = () => !node.hidden;

  const store = new Map<string, Record<string, string>>();
  const cache: PageCacheBridge = {
    async read(url, target) {
      return { ...store.get(`${target}\n${url}`) };
    },
    async write(url, target, entries) {
      const key = `${target}\n${url}`;
      store.set(key, { ...store.get(key), ...entries });
    },
    async remove(url, target) {
      store.delete(`${target}\n${url}`);
    },
  };

  let calls = 0;
  let version = 1;
  const notices: [string, NoticeAction | undefined][] = [];
  const translate = async (text: string | string[]): Promise<Translation> => {
    calls++;
    if (Array.isArray(text)) {
      return { text: JSON.stringify(text.map((item, i) => [`p${i + 1}`, `v${version}:${item}`])), target: 'zh-CN' };
    }
    return { text: `v${version}:${text}`, target: 'zh-CN' };
  };

  const page = createPageTranslator(document, (message, action) => notices.push([message, action]), cache, translate);
  await page.toggle('zh-CN');
  expect(calls).toBe(2);
  expect(document.querySelectorAll('span[lang="zh-CN"]')).toHaveLength(2);

  // Restore original and translate again: hits cache with zero API requests.
  await page.toggle('zh-CN');
  await page.toggle('zh-CN');
  expect(calls).toBe(2);
  expect(notices.at(-1)).toEqual(['已加载缓存译文', 'retranslate']);
  expect(document.querySelector('p span[lang="zh-CN"]')?.textContent).toBe('v1:First paragraph of the article.');

  // Add a third paragraph: only the new paragraph hits the API.
  await page.toggle('zh-CN');
  const third = document.createElement('p');
  third.textContent = 'Third paragraph added later.';
  third.checkVisibility = () => true;
  document.querySelector('article')!.append(third);
  await page.toggle('zh-CN');
  expect(calls).toBe(3);
  expect(document.querySelectorAll('span[lang="zh-CN"]')).toHaveLength(3);

  // Retranslate clears the page cache, rescans newly appended paragraphs, and fetches fresh translations.
  const fourth = document.createElement('p');
  fourth.textContent = 'constructor';
  fourth.checkVisibility = () => true;
  document.querySelector('article')!.append(fourth);
  version = 2;
  await page.retranslate();
  expect(calls).toBe(7);
  expect(document.querySelectorAll('span[lang="zh-CN"]')).toHaveLength(4);
  expect(document.querySelector('p span[lang="zh-CN"]')?.textContent).toBe('v2:First paragraph of the article.');

  // Retranslate does nothing after SPA navigation to another URL.
  Object.defineProperty(document, 'URL', { value: 'https://example.org/other', configurable: true });
  await page.retranslate();
  expect(calls).toBe(7);
});

test('cached unchanged translations still offer retranslate so users can recover from bad echoes', async () => {
  const { document } = parseHTML('<html><head></head><body><main><p>constructor</p></main></body></html>');
  Object.defineProperty(document, 'URL', { value: 'https://example.org/echo' });
  for (const node of document.querySelectorAll<HTMLElement>('*')) node.checkVisibility = () => !node.hidden;

  const store = new Map<string, Record<string, string>>();
  const cache: PageCacheBridge = {
    async read(url, target) {
      return { ...store.get(`${target}\n${url}`) };
    },
    async write(url, target, entries) {
      const key = `${target}\n${url}`;
      store.set(key, { ...store.get(key), ...entries });
    },
    async remove(url, target) {
      store.delete(`${target}\n${url}`);
    },
  };

  let reply = 'constructor';
  const notices: [string, NoticeAction | undefined][] = [];
  const page = createPageTranslator(
    document,
    (message, action) => notices.push([message, action]),
    cache,
    async () => ({ text: reply, target: 'zh-CN' }),
  );
  await page.toggle('zh-CN');
  await page.toggle('zh-CN');
  expect(notices.at(-1)).toEqual(['正文无需翻译', 'retranslate']);

  reply = '构造函数';
  await page.retranslate();
  expect(document.querySelector('p span[lang="zh-CN"]')?.textContent).toBe('构造函数');
});

test('invalidates translated snapshots when a hash-routed SPA replaces main while keeping an external title', async () => {
  const ch1 = 'We followed the river past the old bridge and recorded how the current shifted along the gravel bar. '.repeat(3).trim();
  const ch2 = 'At dawn the tide retreated across the flats and left long ribbons of smooth sand behind. '.repeat(3).trim();
  const { document } = parseHTML(
    `<html><head></head><body><section class="hero"><h1>Field notes</h1></section><main><p>${ch1}</p></main></body></html>`,
  );
  Object.defineProperty(document, 'URL', { value: 'https://example.org/book#ch1', configurable: true });
  for (const node of document.querySelectorAll<HTMLElement>('*')) node.checkVisibility = () => !node.hidden;

  const emptyCache: PageCacheBridge = {
    async read() { return {}; },
    async write() {},
    async remove() {},
  };
  const page = createPageTranslator(
    document,
    () => {},
    emptyCache,
    async (text) => ({ text: `zh:${Array.isArray(text) ? text[0] : text}`, target: 'zh-CN' }),
  );
  await page.toggle('zh-CN');
  expect(document.querySelectorAll('span[lang="zh-CN"]')).toHaveLength(2);

  // Hash route replaces <main> while keeping the external <h1> connected.
  Object.defineProperty(document, 'URL', { value: 'https://example.org/book#ch2', configurable: true });
  const next = document.createElement('p');
  next.textContent = ch2;
  next.checkVisibility = () => true;
  document.querySelector('main')!.replaceChildren(next);

  expect(page.restore()).toBe(false);
  expect(document.querySelectorAll('span[lang="zh-CN"]')).toHaveLength(0);
  await page.toggle('zh-CN');
  expect(document.querySelector('main p span[lang="zh-CN"]')?.textContent).toBe(`zh:${ch2}`);

  // Replacing <main> again while translated invalidates selection context immediately.
  const ch3 = 'By afternoon the wind turned inland and carried the scent of pine over the dunes. '.repeat(3).trim();
  const third = document.createElement('p');
  third.textContent = ch3;
  third.checkVisibility = () => true;
  document.querySelector('main')!.replaceChildren(third);
  expect(page.selectionContext(third.firstChild)).toBe(`Field notes\n\n${ch3}`);
});
