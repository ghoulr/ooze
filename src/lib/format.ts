export const headings = 'h1,h2,h3,h4,h5,h6';
const blocks = 'p,li,div,blockquote';
const marker = /<(\/?)(h[1-6]|strong|su[pb]|a\d+)>/g;
const formatted = `${headings},strong,b,sup,sub,a[href]`;
const scriptLinkStyle = 'text-decoration:none;border-bottom:none;padding-inline:.12em;font-size:inherit;line-height:inherit';

export function stripMarkers(text: string) {
  return text.replace(marker, '');
}

type Script = 'sup' | 'sub';

export interface Source {
  text: string;
  links: string[];
}

function scriptTag(el: Element): Script | undefined {
  if (el.localName === 'sup' || el.localName === 'sub') return el.localName;
  if (el.matches(`${headings},${blocks}`)) return;
  const align = el.ownerDocument.defaultView?.getComputedStyle?.(el).verticalAlign
    ?? (el as HTMLElement).style?.verticalAlign;
  if (align === 'super') return 'sup';
  if (align === 'sub') return 'sub';
}

function isScriptOnly(element: HTMLElement) {
  let hasScript = false;
  for (const child of element.childNodes) {
    if (child.nodeType === child.ELEMENT_NODE && ['sup', 'sub'].includes((child as Element).localName)) {
      hasScript = true;
    } else if (child.nodeType !== child.TEXT_NODE || child.textContent?.trim()) {
      return false;
    }
  }
  return hasScript;
}

export function readSource(root: Element | ChildNode[], plain: string, range?: Range): Source {
  const links: string[] = [];
  // A selection can start inside several nested formatting elements.
  if (range && !Array.isArray(root)) {
    for (let parent = root.parentElement; parent; parent = parent.parentElement) {
      if (parent.matches(formatted) || scriptTag(parent)) root = parent;
    }
  }
  if (!Array.isArray(root) && !root.firstElementChild && !root.matches(formatted) && !scriptTag(root)) {
    return { text: plain, links };
  }

  function read(node: Node, activeScript?: Script): string {
    if (range && !range.intersectsNode(node)) return '';
    if (node.nodeType === node.TEXT_NODE) {
      const start = range?.startContainer === node ? range.startOffset : 0;
      const end = range?.endContainer === node ? range.endOffset : undefined;
      return node.textContent!.slice(start, end).replace(/\s+/g, ' ');
    }
    if (node.nodeType !== node.ELEMENT_NODE) return '';
    const el = node as HTMLElement;
    if (el.matches('script,style,template,[hidden],[aria-hidden="true"]')) return '';
    if (el.localName === 'br') return '\n';
    const script = scriptTag(el);
    const nextScript = script ?? activeScript;
    const text = Array.from(el.childNodes, child => read(child, nextScript)).join('');
    if (!text.trim()) return text;
    let output = text;
    if (el.matches('strong,b')) output = `<strong>${output}</strong>`;
    if (el.matches(headings)) return `<${el.localName}>${output}</${el.localName}>\n`;
    if (el.matches('a[href]')) {
      const url = URL.parse(el.getAttribute('href')!, el.baseURI);
      if (url && ['https:', 'http:'].includes(url.protocol)) {
        const id = links.push(url.href);
        output = `<a${id}>${output}</a${id}>`;
      }
    }
    if (script && script !== activeScript) output = `<${script}>${output}</${script}>`;
    return el.matches(blocks) ? output + '\n' : output;
  }

  const text = (Array.isArray(root) ? root.map(node => read(node)).join('') : read(root)).trim();
  // Never include hidden content or text outside the actual selection.
  if (stripMarkers(text).replace(/\s/g, '') !== plain.replace(/\s/g, '')) {
    return { text: plain, links: [] };
  }
  return { text, links };
}

function createElement(parent: HTMLElement, tag: string, links: string[]) {
  const doc = parent.ownerDocument;
  if (tag === 'strong') {
    const strong = doc.createElement('strong');
    strong.style.fontWeight = '700';
    return strong;
  }
  if (tag === 'sup' || tag === 'sub') {
    if (parent.closest(tag)) return;
    const script = doc.createElement(tag);
    script.style.cssText = tag === 'sup'
      ? 'font-size:.72em;line-height:0;position:relative;vertical-align:baseline;top:-.5em'
      : 'font-size:.72em;line-height:0;position:relative;vertical-align:baseline;bottom:-.25em';
    return script;
  }
  if (tag.startsWith('h')) {
    if (parent.closest(headings)) return;
    const title = doc.createElement('span');
    title.style.cssText = 'display:block;font-weight:700;line-height:1.4';
    title.style.fontSize = `${Math.max(1, 1.6 - Number(tag[1]) * 0.15)}em`;
    return title;
  }
  const url = links[Number(tag.slice(1)) - 1];
  if (!url || parent.closest('a')) return;
  const link = doc.createElement('a');
  link.href = url;
  link.style.cssText = parent.closest('sup,sub')
    ? scriptLinkStyle
    : 'text-decoration:underline;text-underline-offset:.18em';
  return link;
}

export function renderTranslation(target: HTMLElement, text: string, links: string[]) {
  text = text.replace(/^<p>(.*)<\/p>$/s, '$1');
  target.replaceChildren();
  const stack = [{ tag: '', element: target }];
  let offset = 0;
  for (const match of text.matchAll(marker)) {
    const parent = stack.at(-1)!;
    parent.element.append(text.slice(offset, match.index));
    offset = match.index + match[0].length;
    const tag = match[2]!;
    if (match[1]) {
      if (parent.tag === tag) {
        stack.pop();
        if (parent.element.localName === 'a' && isScriptOnly(parent.element)) {
          parent.element.style.cssText = scriptLinkStyle;
        }
      }
      continue;
    }

    const element = createElement(parent.element, tag, links);
    if (!element) continue;
    parent.element.append(element);
    stack.push({ tag, element });
  }
  if (stack.length > 1) {
    // An unclosed link must not turn the rest of the paragraph into a link.
    target.textContent = stripMarkers(text);
    return;
  }
  target.append(text.slice(offset));
}
