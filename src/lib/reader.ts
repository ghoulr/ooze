import { Readability } from '@mozilla/readability';
import { headings } from './format';

const blocks = `p, ${headings}, li, blockquote, figcaption, [role="paragraph"]`;
const candidates = blocks + ', div';
const excluded = [
  'nav', 'pre', 'code', 'form', 'button', 'dialog', '[hidden]',
  '[role="navigation"]', '[role="menu"]',
  '[role="doc-bibliography"]', '[role="doc-biblioentry"]', 'ol.references', 'ul.references',
  '[itemprop="author"]', '[itemprop="datePublished"]', '[itemprop="dateModified"]',
  '[aria-hidden="true"]', '[translate="no"]', '.notranslate',
].join(',');

const ignored = [
  excluded, 'aside', 'footer', '[role="complementary"]', '[role="contentinfo"]',
  '[role="doc-endnotes"]', '[role="doc-footnote"]', '[data-footnotes]',
].join(',');

function contentRoot(doc: Document) {
  return doc.querySelector('main, [role="main"]') ?? doc.body;
}

function isContent(node: HTMLElement) {
  if (node.isContentEditable || node.closest(ignored) || node.querySelector(blocks)) return false;
  if (/(^|[\s_-])(author|byline|pubdates?|metadata|footer)([\s_-]|$)/i.test(node.className)) return false;
  if (node.matches('div:not([role="paragraph"])')) {
    if (node.parentElement?.closest(blocks)) return false;
    if (node.querySelector('div, section, article, ul, ol, table, pre, form, nav, button')) return false;
    return Array.from(node.childNodes).some(child => child.nodeType === child.TEXT_NODE && child.textContent?.trim());
  }
  if (node.closest('li, [role="listitem"]')) {
    if (node.querySelector(':scope > cite')?.textContent?.trim() === node.textContent?.trim()) return false;
    return node.querySelector('a[href]')?.textContent?.trim() !== node.textContent?.trim();
  }
  return true;
}

function extract(doc: Document, nodes: HTMLElement[]) {
  const copy = doc.cloneNode(true) as Document;
  const root = contentRoot(copy);
  if (root !== copy.body) copy.body.replaceChildren(root);

  // Readability may rebuild the DOM. Keep stable indices only on the disposable copy.
  root.querySelectorAll<HTMLElement>(candidates).forEach((node, i) => {
    if (!isContent(nodes[i]!)) return;
    if (node.matches('div')) {
      // Plain text divs are otherwise unwrapped during extraction.
      const paragraph = copy.createElement('p');
      paragraph.append(...node.childNodes);
      node.append(paragraph);
      node = paragraph;
    }
    node.dataset.oozeBlock = String(i);
  });
  const article = new Readability(copy, {
    charThreshold: 1,
    serializer: node => (node as Element).querySelectorAll<HTMLElement>('[data-ooze-block]'),
  }).parse();
  return new Set(Array.from(article?.content ?? [], node => Number(node.dataset.oozeBlock)));
}

function includeFootnotes(body: HTMLElement[]) {
  const result = new Set(body);
  const refs = body.flatMap(node => Array.from(node.querySelectorAll('a[role~="doc-noteref"], a[data-footnote-ref]')));
  for (const ref of refs) {
    const href = ref.getAttribute('href');
    if (!href?.startsWith('#')) continue;
    const note = ref.ownerDocument.getElementById(href.slice(1));
    if (!note?.matches('p, li, [role="doc-footnote"]')) continue;
    const paragraphs = note.querySelectorAll<HTMLElement>('p');
    for (const block of paragraphs.length ? paragraphs : [note]) {
      if (!block.closest(excluded) && !block.isContentEditable && !block.querySelector(blocks)) result.add(block);
    }
  }
  return [...result];
}

export function articleCandidates(doc: Document) {
  return Array.from(contentRoot(doc).querySelectorAll<HTMLElement>(candidates));
}

export function articleBlocks(doc: Document, nodes = articleCandidates(doc)) {
  const selected = extract(doc, nodes);
  const first = nodes.findIndex((node, i) => selected.has(i) && !node.matches(headings));
  if (first < 0) return [];

  // Reader mode can separate the title and introductory paragraph from the body.
  const before = nodes.slice(0, first);
  const title = before.findLastIndex(node => node.matches('h1') && isContent(node));
  if (title >= 0) {
    selected.add(title);
    const header = nodes[title]!.parentElement;
    if (header && !header.contains(nodes[first]!)) {
      const lead = before.findLastIndex((node, i) => i > title && node.matches('p') &&
        header.contains(node) && !node.closest('details') && !node.querySelector('time') && isContent(node));
      if (lead >= 0) selected.add(lead);
    }
  }
  return includeFootnotes(nodes.filter((_, i) => selected.has(i)));
}
