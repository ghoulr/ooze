import { browser } from 'wxt/browser';
import { prepareArticle, translateArticle } from './article';
import { decodeBatch, isOversized } from './batch';
import { headings, readSource, renderTranslation } from './format';
import type { Language } from './language';
import { articleBlocks, articleCandidates, blockElement, hasText, InlineParagraph, type Block } from './reader';
import type { Translation } from './translate';

export async function requestTranslation(text: string | string[], context = '', target?: Language): Promise<Translation> {
  try {
    return await browser.runtime.sendMessage({ type: 'translate', text, context, target });
  } catch {
    return { error: '扩展连接已断开，请刷新网页后重试。' };
  }
}

function appendTranslation(node: Block, text: string, links: string[], target: Language) {
  const element = blockElement(node);
  const line = element.ownerDocument.createElement('span');
  line.lang = target;
  line.dir = 'ltr';
  line.translate = false;
  line.style.cssText = `
    display:block; margin:.35em 0 0; padding:0; text-align:inherit;
    font-size:min(1em, 19px); font-weight:400; font-style:normal;
    line-height:1.7; white-space:pre-line; letter-spacing:normal; text-transform:none;
    text-wrap:pretty; text-autospace:normal; color:color-mix(in srgb, currentColor 85%, transparent);
  `;
  if (element.matches(headings)) {
    line.style.fontSize = 'clamp(min(1em, 18px), .72em, 36px)';
    line.style.fontWeight = 'inherit';
    line.style.lineHeight = '1.35';
    line.style.textWrap = 'balance';
  }
  if (node instanceof InlineParagraph) node.parts.at(-1)!.after(line);
  else node.append(line);
  renderTranslation(line, text, links);
  return line;
}

function readArticle(doc: Document, url: string, candidates: HTMLElement[]) {
  const nodes = articleBlocks(doc, candidates).filter(hasText);
  const article = prepareArticle(nodes.map(node => node.innerText.trim()));
  return { url, count: candidates.length, nodes, ...article };
}

function matchesSource(node: Block, text: string) {
  return node.isConnected && node.innerText.trim() === text;
}

export function createPageTranslator(doc: Document, notify: (message: string, error?: boolean) => void) {
  let current: HTMLElement[] | undefined;
  let snapshot: ReturnType<typeof readArticle> | undefined;

  function clear() {
    current?.forEach((line) => line.remove());
    current = undefined;
  }

  function getArticle() {
    const url = doc.URL.split('#')[0]!;
    if (snapshot && (snapshot.url !== url || !snapshot.nodes.some(node => node.isConnected))) {
      clear();
      snapshot = undefined;
    }
    // Never extract the translated DOM as source material.
    const cached = snapshot;
    if (cached && current) return cached;
    const candidates = articleCandidates(doc);
    if (cached && cached.count === candidates.length &&
      cached.nodes.every((node, i) => matchesSource(node, cached.texts[i]!))) return cached;

    snapshot = readArticle(doc, url, candidates);
    return snapshot;
  }

  function selectionContext(anchor: Node | null) {
    const { nodes, groups } = getArticle();
    const group = groups.find(({ indices }) => indices.some(i => nodes[i]!.contains(anchor)));
    return (group ?? groups[0])?.context ?? '';
  }

  async function toggle(target: Language) {
    const article = getArticle();
    if (current) {
      clear();
      return notify('已恢复原文');
    }
    const { nodes, texts } = article;
    if (!nodes.length) return notify('没有找到需要翻译的正文');
    notify('正在翻译正文…');
    const lines: HTMLElement[] = [];
    current = lines;
    let failed = false;

    function unchanged(index: number) {
      return matchesSource(nodes[index]!, texts[index]!);
    }

    async function visit(indices: number[], context: string): Promise<boolean> {
      if (current !== lines || failed) return false;
      const items = indices.filter(unchanged).map(index => {
        const node = nodes[index]!;
        const source = readSource(node instanceof InlineParagraph ? node.parts : node, texts[index]!);
        return { index, node, source };
      });
      if (!items.length) return true;
      const passages = items.map(item => item.source.text);
      const result = await requestTranslation(passages.length === 1 ? passages[0]! : passages, context, target);
      if (current !== lines || failed) return false;
      if ('error' in result) {
        failed = true;
        if (!lines.length) clear();
        notify(result.error, true);
        return false;
      }

      const replies = items.length === 1 ? [result.text] : decodeBatch(result.text, items.length);
      const retry: [number, string][] = [];
      items.forEach(({ index, node, source }, i) => {
        if (!unchanged(index)) return;
        const reply = replies[i];
        if (!reply) {
          if (items.length > 1) retry.push([index, context]);
        } else if (isOversized(source.text, reply)) {
          if (items.length > 1) retry.push([index, '']);
        } else if (reply !== texts[index] && reply !== source.text) {
          lines.push(appendTranslation(node, reply, source.links, target));
        }
      });
      // Retry missing or oversized batch entries once, using the same worker.
      for (const [index, nextContext] of retry) {
        if (!(await visit([index], nextContext))) return false;
      }
      return true;
    }

    await translateArticle(article, visit);
    if (current === lines && !lines.length) {
      clear();
      notify('正文无需翻译');
    }
  }
  return { toggle, clear, selectionContext };
}
