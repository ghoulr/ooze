import { expect, test } from 'bun:test';
import { parseHTML } from 'linkedom';
import { createPageTranslator } from '../src/lib/page';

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
