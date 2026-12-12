import { browser } from 'wxt/browser';
import { translateArticle } from './article';
import type { Translation } from './translate';

const blocks = 'p, h1, h2, h3, h4, h5, h6, li, blockquote, figcaption, [role="paragraph"]';
const ignored = [
  'nav', 'aside', 'footer', 'pre', 'code', 'form', 'button', 'dialog', '[hidden]',
  '[role="navigation"]', '[aria-hidden="true"]', '[translate="no"]', '.notranslate',
].join(',');

function isParagraph(node: HTMLElement) {
  if (node.isContentEditable || node.closest(ignored) || node.querySelector(blocks)) return false;
  if (node.matches('div:not([role="paragraph"])')) {
    if (node.parentElement?.closest(blocks)) return false;
    if (node.querySelector('div, section, article, ul, ol, table, pre, form, nav, button')) return false;
    if (!Array.from(node.childNodes).some((child) => child.nodeType === Node.TEXT_NODE && child.textContent?.trim())) return false;
  }
  if (!node.checkVisibility({ visibilityProperty: true, opacityProperty: true })) return false;
  const text = node.innerText.trim();
  return /\p{L}/u.test(text) && !/^[\p{Script=Han}\p{P}\p{N}\s]+$/u.test(text);
}

function paragraphs() {
  const main = document.querySelector('main, [role="main"]') ?? document.body;
  const articles = main.querySelectorAll('article');
  const root = articles.length === 1 ? articles[0]! : main;
  return Array.from(root.querySelectorAll<HTMLElement>(blocks + ', div')).filter(isParagraph);
}

export async function requestTranslation(text: string, context = ''): Promise<Translation> {
  try {
    return await browser.runtime.sendMessage({ type: 'translate', text, context });
  } catch {
    return { error: '扩展连接已断开，请刷新网页后重试。' };
  }
}

function appendTranslation(node: HTMLElement, text: string) {
  const line = document.createElement('span');
  line.lang = 'zh-CN';
  line.dir = 'ltr';
  line.translate = false;
  line.style.cssText = `
    display:block; margin-top:.45em; padding-left:.8em; border-left:2px solid #58b398;
    font-size:min(1em, 19px); font-weight:400; font-style:normal; text-align:start;
    line-height:1.75; white-space:pre-line; letter-spacing:normal; text-transform:none;
  `;
  line.textContent = text;
  node.append(line);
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
    const nodes = paragraphs();
    if (!nodes.length) return notify('没有找到需要翻译的正文');
    notify('正在翻译正文…');
    const lines: HTMLElement[] = [];
    current = lines;
    const texts = nodes.map((node) => node.innerText.trim());
    let failed = false;

    await translateArticle(texts, async (index, context) => {
      if (current !== lines) return false;
      const node = nodes[index]!;
      const text = texts[index]!;
      if (!node.isConnected || node.innerText.trim() !== text) return true;
      contexts.set(node, context);
      const result = await requestTranslation(text, context);
      if (current !== lines || failed) return false;
      if ('error' in result) {
        failed = true;
        if (!lines.length) clear();
        notify(result.error, true);
        return false;
      }
      if (node.isConnected && node.innerText.trim() === text && result.text !== text) {
        lines.push(appendTranslation(node, result.text));
      }
      return true;
    });
  }
  return { toggle, clear, selectionContext };
}
