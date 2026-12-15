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

export function contentRoot(doc: Document) {
  return doc.querySelector<HTMLElement>('main, [role="main"]') ?? doc.body;
}

function isIgnored(node: HTMLElement) {
  return node.isContentEditable || node.closest(ignored) ||
    /(^|[\s_-])(author|byline|pubdates?|metadata|footer)([\s_-]|$)/i.test(node.className);
}

function isContent(node: HTMLElement, copy: HTMLElement) {
  if (isIgnored(node) || copy.querySelector(blocks)) return false;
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

function isVisible(node: HTMLElement) {
  return node.checkVisibility({ visibilityProperty: true, opacityProperty: true });
}

function isTruncated(node: HTMLElement) {
  const style = node.ownerDocument.defaultView?.getComputedStyle?.(node);
  return style?.whiteSpace === 'nowrap' && style.textOverflow === 'ellipsis' && node.scrollWidth > node.clientWidth;
}

export function hasText(node: Block) {
  const element = blockElement(node);
  return isVisible(element) && !isTruncated(element) && /\p{L}/u.test(node.innerText);
}

export class InlineParagraph {
  constructor(readonly parent: HTMLElement, readonly parts: ChildNode[]) {}

  get textContent() {
    return this.parts.map(node => node.textContent).join('');
  }

  get innerText() {
    return this.parts.map(node => {
      if (node.nodeType === node.TEXT_NODE) return node.textContent!.replace(/\s+/g, ' ');
      if (node.nodeName === 'BR') return '\n';
      const element = node as HTMLElement;
      return !element.matches(ignored) && isVisible(element) ? element.innerText : '';
    }).join('').replace(/[ \t]+/g, ' ');
  }

  get isConnected() {
    return this.parent.isConnected && this.parts.every((node, i) =>
      node.parentNode === this.parent && (!i || node.previousSibling === this.parts[i - 1]));
  }

  contains(anchor: Node | null) {
    return this.parts.some(node => node.contains(anchor));
  }
}

export type Block = HTMLElement | InlineParagraph;

export function blockElement(node: Block) {
  return node instanceof InlineParagraph ? node.parent : node;
}

function paragraphRanges(children: ChildNode[]) {
  const ranges: [number, number][] = [];
  let blankLine = false;
  let start = 0;
  for (const [i, node] of children.entries()) {
    if (node.nodeType === node.TEXT_NODE) continue;
    if (node.nodeName === 'BR') {
      let next = i + 1;
      while (children[next]?.nodeType === node.TEXT_NODE && !children[next]!.textContent?.trim()) next++;
      if (children[next]?.nodeName !== 'BR') continue;
      blankLine = true;
      ranges.push([start, i]);
      start = next + 1;
    } else {
      const el = node as Element;
      if (node.nodeType === node.ELEMENT_NODE && el.matches('span, font, a, b, strong, i, em, u, sup, sub') &&
        !el.querySelector(candidates + ', br + br')) continue;
      ranges.push([start, i]);
      start = i + 1;
    }
  }
  ranges.push([start, children.length]);
  return blankLine ? ranges : [];
}

// Give runs separated by blank lines real paragraphs only in the Readability copy.
function wrapParagraphs(parent: HTMLElement, original: HTMLElement, sources: Map<HTMLElement, Block>) {
  if (isIgnored(original) || original.closest(blocks)) return;
  const children = Array.from(parent.childNodes);
  const live = Array.from(original.childNodes);
  for (const [start, end] of paragraphRanges(children)) {
    const parts = children.slice(start, end);
    if (!parts.some(node => node.nodeName !== 'A' && node.textContent?.trim())) continue;
    const paragraph = parent.ownerDocument.createElement('p');
    parts[0]!.before(paragraph);
    paragraph.append(...parts);
    sources.set(paragraph, new InlineParagraph(original, live.slice(start, end)));
  }
}

function extract(doc: Document, originals: HTMLElement[]) {
  const copy = doc.cloneNode(true) as Document;
  const root = contentRoot(copy);
  if (root !== copy.body) copy.body.replaceChildren(root);

  const sources = new Map<HTMLElement, Block>();
  const parents = new Map<HTMLElement, HTMLElement>();
  articleCandidates(copy).forEach((node, i) => {
    const original = originals[i]!;
    if (node.localName === 'br') parents.set(node.parentElement!, original.parentElement!);
    else sources.set(node, original);
  });
  for (const [parent, original] of parents) wrapParagraphs(parent, original, sources);

  // Readability may rebuild the DOM. Keep stable indices only on the disposable copy.
  const nodes: Block[] = [];
  root.querySelectorAll<HTMLElement>(candidates).forEach(node => {
    const source = sources.get(node)!;
    if (!(source instanceof InlineParagraph) && !isContent(source, node)) return;
    if (node.matches('div')) {
      // Plain text divs are otherwise unwrapped during extraction.
      const paragraph = copy.createElement('p');
      paragraph.append(...node.childNodes);
      node.append(paragraph);
      node = paragraph;
    }
    node.dataset.oozeBlock = String(nodes.length);
    nodes.push(source);
  });
  const article = new Readability(copy, {
    serializer: node => (node as Element).querySelectorAll<HTMLElement>('[data-ooze-block]'),
  }).parse();
  const selected = new Set(Array.from(article?.content ?? [], node => Number(node.dataset.oozeBlock)));
  return { nodes, selected };
}

function includeFootnotes(body: Block[]) {
  const result = new Set(body);
  const selector = 'a[role~="doc-noteref"], a[data-footnote-ref]';
  const refs = body.flatMap(node => {
    if (!(node instanceof InlineParagraph)) return Array.from(node.querySelectorAll(selector));
    return node.parts.flatMap(part => {
      if (part.nodeType !== part.ELEMENT_NODE) return [];
      const el = part as Element;
      return el.matches(selector) ? [el] : Array.from(el.querySelectorAll(selector));
    });
  });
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

function isCommentElement(el: Element) {
  if (el.matches('#comments, #disqus_thread, [role="comment"], [data-comment-id]')) return true;
  const cls = typeof el.className === 'string' ? el.className : '';
  const tokens = `${el.id} ${cls}`.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/[-_]+/g, ' ').toLowerCase();
  return /\b(comments|comment (list|section|thread|tree|area|box|item|body))\b/.test(tokens);
}

function inComments(node: Block) {
  for (let el: Element | null = blockElement(node); el && el !== el.ownerDocument.body; el = el.parentElement) {
    if (isCommentElement(el)) return true;
  }
  return false;
}

export function articleCandidates(doc: Document) {
  return Array.from(contentRoot(doc).querySelectorAll<HTMLElement>(candidates + ', br + br'));
}

function recoverExternalHeader(doc: Document, root: HTMLElement): HTMLElement[] {
  const nodes = Array.from(doc.body.querySelectorAll<HTMLElement>('h1, p, main, [role="main"]'));
  const before = nodes.slice(0, nodes.indexOf(root));
  const index = before.findLastIndex(node =>
    node.matches('h1') && !isIgnored(node) && hasText(node) &&
    !node.closest('header, [role="banner"]')?.querySelector('nav, [role="navigation"]'));
  if (index < 0) return [];
  const title = before[index]!;
  const header = title.parentElement;
  if (!header || (!header.contains(root) && header.querySelector('nav, [role="navigation"]'))) return [title];
  const lead = before.slice(index + 1).findLast(node =>
    node.matches('p') && header.contains(node) && !isIgnored(node) && hasText(node) &&
    !node.closest('details') && !node.querySelector('time'));
  return lead ? [title, lead] : [title];
}

export function articleBlocks(doc: Document, candidates = articleCandidates(doc)) {
  const { nodes, selected } = extract(doc, candidates);
  const elements = nodes.map(blockElement);
  const prose = (i: number) => !elements[i]!.matches(headings) && hasText(nodes[i]!);
  if ([...selected].some(i => !inComments(nodes[i]!) && prose(i))) {
    for (const i of selected) {
      if (inComments(nodes[i]!)) selected.delete(i);
    }
  }
  const first = elements.findIndex((_, i) => selected.has(i) && prose(i));
  if (first < 0) return [];

  // Reader mode can separate the title and introductory paragraph from the body.
  const before = elements.slice(0, first);
  const title = before.findLastIndex(node => node.matches('h1') && hasText(node));
  let preamble: HTMLElement[] = [];
  if (title >= 0) {
    selected.add(title);
    const header = elements[title]!.parentElement;
    if (header && !header.contains(elements[first]!)) {
      const lead = before.findLastIndex((node, i) => i > title && node.matches('p') && hasText(node) &&
        header.contains(node) && !node.closest('details') && !node.querySelector('time'));
      if (lead >= 0) selected.add(lead);
    }
  } else {
    const root = contentRoot(doc);
    if (root !== doc.body) preamble = recoverExternalHeader(doc, root);
  }
  return includeFootnotes([...preamble, ...nodes.filter((_, i) => selected.has(i))]);
}
