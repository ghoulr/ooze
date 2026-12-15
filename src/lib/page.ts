import { browser } from 'wxt/browser';
import { prepareArticle, translateArticle } from './article';
import { decodeBatch, isOversized } from './batch';
import { headings, readSource, renderTranslation } from './format';
import type { Language } from './language';
import { articleBlocks, articleCandidates, blockElement, contentRoot, hasText, InlineParagraph, type Block } from './reader';
import type { Translation } from './translate';

export type NoticeAction = 'settings' | 'retranslate';

export interface PageCacheBridge {
  read(url: string, target: Language): Promise<Record<string, string>>;
  write(url: string, target: Language, entries: Record<string, string>): Promise<void>;
  remove(url: string, target: Language): Promise<void>;
}

const runtimeCache: PageCacheBridge = {
  async read(url, target) {
    try {
      const result = await browser.runtime.sendMessage({ type: 'cache:get', url, target });
      return result && typeof result === 'object' ? result : {};
    } catch {
      return {};
    }
  },
  async write(url, target, entries) {
    try {
      await browser.runtime.sendMessage({ type: 'cache:put', url, target, entries });
    } catch {
      // Ignore cache write failures when the extension context has disconnected.
    }
  },
  async remove(url, target) {
    try {
      await browser.runtime.sendMessage({ type: 'cache:delete', url, target });
    } catch {
      // Ignore cache delete failures when the extension context has disconnected.
    }
  },
};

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

export function createPageTranslator(
  doc: Document,
  notify: (message: string, action?: NoticeAction) => void,
  cache: PageCacheBridge = runtimeCache,
  translate: typeof requestTranslation = requestTranslation,
) {
  let current: HTMLElement[] | undefined;
  let lastTarget: Language | undefined;
  let lastUrl: string | undefined;
  let snapshot: ReturnType<typeof readArticle> | undefined;

  function clear() {
    current?.forEach((line) => line.remove());
    current = undefined;
  }

  function isSnapshotValid() {
    if (!snapshot || snapshot.url !== doc.URL.split('#')[0]) return false;
    const root = contentRoot(doc);
    return snapshot.nodes.some(node => root.contains(blockElement(node)));
  }

  function getArticle() {
    const url = doc.URL.split('#')[0]!;
    if (snapshot && !isSnapshotValid()) {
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

  async function run(target: Language, fresh: boolean) {
    if (fresh) clear();
    const article = getArticle();
    if (current) {
      clear();
      return notify('已恢复原文');
    }
    const { url, nodes, texts } = article;
    if (!nodes.length) return notify('没有找到需要翻译的正文');

    lastTarget = target;
    lastUrl = url;
    const lines: HTMLElement[] = [];
    current = lines;
    if (fresh) await cache.remove(url, target);
    const cached = fresh ? {} : await cache.read(url, target);
    if (current !== lines) return;

    const hit = new Set<number>();
    nodes.forEach((node, index) => {
      if (!matchesSource(node, texts[index]!)) return;
      const source = readSource(node instanceof InlineParagraph ? node.parts : node, texts[index]!);
      if (!Object.hasOwn(cached, source.text)) return;
      const reply = cached[source.text];
      if (typeof reply !== 'string' || !reply || isOversized(source.text, reply)) return;
      hit.add(index);
      if (reply !== texts[index] && reply !== source.text) {
        lines.push(appendTranslation(node, reply, source.links, target));
      }
    });

    if (hit.size === nodes.length) {
      if (!lines.length) {
        clear();
        return notify('正文无需翻译', 'retranslate');
      }
      return notify('已加载缓存译文', 'retranslate');
    }

    notify('正在翻译正文…');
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
      const result = await translate(passages.length === 1 ? passages[0]! : passages, context, target);
      if (current !== lines || failed) return false;
      if ('error' in result) {
        failed = true;
        if (!lines.length) clear();
        notify(result.error, 'settings');
        return false;
      }

      const replies = items.length === 1 ? [result.text] : decodeBatch(result.text, items.length);
      const retry: [number, string][] = [];
      const saved: Record<string, string> = Object.create(null);
      items.forEach(({ index, node, source }, i) => {
        if (!unchanged(index)) return;
        const reply = replies[i];
        if (!reply) {
          if (items.length > 1) retry.push([index, context]);
        } else if (isOversized(source.text, reply)) {
          if (items.length > 1) retry.push([index, '']);
        } else {
          saved[source.text] = reply;
          if (reply !== texts[index] && reply !== source.text) {
            lines.push(appendTranslation(node, reply, source.links, target));
          }
        }
      });
      if (Object.keys(saved).length) void cache.write(url, target, saved);
      // Retry missing or oversized batch entries once, using the same worker.
      for (const [index, nextContext] of retry) {
        if (!(await visit([index], nextContext))) return false;
      }
      return true;
    }

    await translateArticle(article, visit, hit);
    if (current !== lines || failed) return;
    if (!lines.length) {
      clear();
      notify('正文无需翻译', hit.size ? 'retranslate' : undefined);
    } else if (hit.size) {
      notify('已加载缓存译文', 'retranslate');
    }
  }

  function restore() {
    if (!current) return false;
    const intact = isSnapshotValid();
    clear();
    if (!intact) {
      snapshot = undefined;
      return false;
    }
    notify('已恢复原文');
    return true;
  }

  function canToggle() {
    const article = getArticle();
    return Boolean(current || article.nodes.length);
  }

  function toggle(target: Language) {
    return run(target, false);
  }

  function retranslate() {
    if (!lastTarget || doc.URL.split('#')[0] !== lastUrl) return;
    return run(lastTarget, true);
  }

  return { restore, canToggle, toggle, retranslate, clear, selectionContext };
}
