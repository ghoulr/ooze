import { expect, test } from 'bun:test';
import { parseHTML } from 'linkedom';
import { readSource, renderTranslation } from '../src/lib/format';

function fragment(html: string) {
  const { document } = parseHTML(`<html><head><base href="https://example.org/docs/"></head><body>${html}</body></html>`);
  return document.body.firstElementChild as HTMLElement;
}

test('keeps nested formatting and restores links by ID even when the translation reorders them', () => {
  const heading = fragment('<h2>From <b><a href="start">start</a></b> to <a href="#end">finish</a></h2>');
  const source = readSource(heading, heading.innerText);
  expect(source.text).toBe('<h2>From <strong><a1>start</a1></strong> to <a2>finish</a2></h2>');

  const target = fragment('<div></div>');
  renderTranslation(target, '<h2>从<a2>终点</a2>回到<strong><a1>起点</a1></strong></h2>', source.links);
  expect(target.textContent).toBe('从终点回到起点');
  expect(target.querySelector('a')?.href).toBe('https://example.org/docs/#end');
  expect(target.querySelector('strong a')?.getAttribute('href')).toBe('https://example.org/docs/start');
});

test('only original web links can become clickable and model HTML stays inert', () => {
  const node = fragment('<p><a href="javascript:alert(1)">Run</a> or <a href="/read">read</a></p>');
  const source = readSource(node, node.innerText);
  expect(source.text).toBe('Run or <a1>read</a1>');
  const target = fragment('<div></div>');
  renderTranslation(target, '<img src=x onerror=alert(1)><a href="/fake">运行</a><a99>或</a99><a1>阅读</a1>', source.links);
  expect(target.querySelector('img')).toBeNull();
  expect(target.querySelectorAll('a')).toHaveLength(1);
  expect(target.querySelector('a')?.href).toBe('https://example.org/read');
  expect(target.textContent).toContain('或阅读');
});

test('falls back to visible text if the marked up source includes extra content', () => {
  const node = fragment('<p><strong>Visible</strong><a style="display:none" href="/private">Private</a></p>');
  expect(readSource(node, 'Visible')).toEqual({ text: 'Visible', links: [] });
});

test('an unclosed link degrades to readable plain text', () => {
  const target = fragment('<div></div>');
  renderTranslation(target, '打开<a1>文档，然后继续阅读。', ['https://example.org/']);
  expect(target.textContent).toBe('打开文档，然后继续阅读。');
  expect(target.querySelector('a')).toBeNull();
});

test('removes an extra model paragraph wrapper without losing inline formatting', () => {
  const target = fragment('<span></span>');
  renderTranslation(target, '<p>参阅<strong>风险报告</strong>。</p>', []);
  expect(target.textContent).toBe('参阅风险报告。');
  expect(target.querySelector('strong')?.textContent).toBe('风险报告');
});
