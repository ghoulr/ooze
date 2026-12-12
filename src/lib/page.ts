import { browser } from 'wxt/browser';
import { translateArticle } from './article';
import { decodeBatch } from './batch';
import { headings, readSource, renderTranslation } from './format';
import { articleBlocks } from './reader';
import type { Translation } from './translate';

function needsTranslation(node: HTMLElement) {
  if (!node.checkVisibility({ visibilityProperty: true, opacityProperty: true })) return false;
  const text = node.innerText.trim();
  return /\p{L}/u.test(text) && !/^[\p{Script=Han}\p{P}\p{N}\s]+$/u.test(text);
}

export async function requestTranslation(text: string | string[], context = ''): Promise<Translation> {
  try {
    return await browser.runtime.sendMessage({ type: 'translate', text, context });
  } catch {
    return { error: '扩展连接已断开，请刷新网页后重试。' };
  }
}

function appendTranslation(node: HTMLElement, text: string, links: string[]) {
  const line = document.createElement('span');
  line.lang = 'zh-CN';
  line.dir = 'ltr';
  line.translate = false;
  line.style.cssText = `
    display:block; margin:.35em 0 0; padding:0; text-align:inherit;
    font-size:min(1em, 19px); font-weight:400; font-style:normal;
    line-height:1.7; white-space:pre-line; letter-spacing:normal; text-transform:none;
    text-wrap:pretty; text-autospace:normal; color:color-mix(in srgb, currentColor 85%, transparent);
  `;
  if (node.matches(headings)) {
    line.style.fontSize = 'clamp(min(1em, 18px), .72em, 36px)';
    line.style.fontWeight = 'inherit';
    line.style.lineHeight = '1.35';
    line.style.textWrap = 'balance';
  }
  node.append(line);
  renderTranslation(line, text, links);
  return line;
}

export function createPageTranslator(notify: (message: string, error?: boolean) => void) {
  let current: HTMLElement[] | undefined;
  const contexts = new Map<HTMLElement, string>();

  function clear() {
    current?.forEach((line) => line.remove());
    current = undefined;
    contexts.clear();
  }

  function selectionContext(anchor: Node | null) {
    for (const [node, context] of contexts) {
      if (node.contains(anchor)) return context;
    }
    return '';
  }

  async function toggle() {
    if (current) {
      clear();
      return notify('已恢复原文');
    }
    const nodes = articleBlocks(document).filter(needsTranslation);
    if (!nodes.length) return notify('没有找到需要翻译的正文');
    notify('正在翻译正文…');
    const lines: HTMLElement[] = [];
    current = lines;
    const texts = nodes.map((node) => node.innerText.trim());
    let failed = false;

    function unchanged(index: number) {
      const node = nodes[index]!;
      return node.isConnected && node.innerText.trim() === texts[index];
    }

    async function visit(indices: number[], context: string): Promise<boolean> {
      if (current !== lines || failed) return false;
      const items = indices.filter(unchanged).map(index => {
        const node = nodes[index]!;
        contexts.set(node, context);
        return { index, node, source: readSource(node, texts[index]!) };
      });
      if (!items.length) return true;
      const targets = items.map(item => item.source.text);
      const result = await requestTranslation(targets.length === 1 ? targets[0]! : targets, context);
      if (current !== lines || failed) return false;
      if ('error' in result) {
        failed = true;
        if (!lines.length) clear();
        notify(result.error, true);
        return false;
      }

      const replies = items.length === 1 ? [result.text] : decodeBatch(result.text, items.length);
      const missing: number[] = [];
      items.forEach(({ index, node, source }, i) => {
        if (!unchanged(index)) return;
        const reply = replies[i];
        if (!reply) missing.push(index);
        else if (reply !== texts[index] && reply !== source.text) {
          lines.push(appendTranslation(node, reply, source.links));
        }
      });
      // Retry missing or ambiguous IDs once, using the same worker and context.
      for (const index of missing) {
        if (!(await visit([index], context))) return false;
      }
      return true;
    }

    await translateArticle(texts, visit);
  }
  return { toggle, clear, selectionContext };
}
