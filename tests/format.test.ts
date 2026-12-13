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

test('preserves CSS-styled citation superscripts and renders superscript links without underlines', () => {
  const node = fragment(
    '<p>On <cite><a href="https://arxiv.org/abs/2607.04434">RoboDojo</a>'
    + '<a style="vertical-align:super" href="#reference-robodojo">1</a></cite>, fine-tuned π<sub>0.5</sub>.</p>',
  );
  const source = readSource(node, node.innerText);
  expect(source.text).toBe('On <a1>RoboDojo</a1><sup><a2>1</a2></sup>, fine-tuned π<sub>0.5</sub>.');
  expect(source.links).toEqual(['https://arxiv.org/abs/2607.04434', 'https://example.org/docs/#reference-robodojo']);

  const target = fragment('<span></span>');
  renderTranslation(target, '在 <a1>RoboDojo</a1><sup><a2>1</a2></sup> 上，微调后的 π<sub>0.5</sub>。', source.links);
  const [nameLink, refLink] = Array.from(target.querySelectorAll('a'));
  expect(nameLink?.style.textDecoration).toBe('underline');
  expect(target.querySelector('sup')?.style.lineHeight).toBe('0');
  expect(refLink?.parentElement?.localName).toBe('sup');
  expect(refLink?.style.textDecoration).toBe('none');
  expect(target.querySelector('sub')?.textContent).toBe('0.5');
});

test('avoids duplicate superscript nesting and styles script-only links cleanly regardless of tag order', () => {
  const node = fragment('<p>Note<sup><a style="vertical-align:super" href="#fn1">1</a></sup> and <a href="/pi">π<sub>0.5</sub></a></p>');
  const source = readSource(node, node.innerText);
  expect(source.text).toBe('Note<sup><a1>1</a1></sup> and <a2>π<sub>0.5</sub></a2>');

  const target = fragment('<span></span>');
  renderTranslation(target, '注释<a1><sup>1</sup></a1>与<a2>π<sub>0.5</sub></a2>', source.links);
  const [refLink, piLink] = Array.from(target.querySelectorAll('a'));
  expect(refLink?.style.textDecoration).toBe('none');
  expect(piLink?.style.textDecoration).toBe('underline');
  expect(piLink?.querySelector('sub')?.textContent).toBe('0.5');
});
