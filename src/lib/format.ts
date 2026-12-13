export const headings = 'h1,h2,h3,h4,h5,h6';
const marker = /<(\/?)(h[1-6]|strong|a\d+)>/g;
const formatted = `${headings},strong,b,a[href]`;

export interface Source {
  text: string;
  links: string[];
}

export function readSource(root: Element | ChildNode[], plain: string, range?: Range): Source {
  const links: string[] = [];
  // A selection can start inside several nested formatting elements.
  if (range && !Array.isArray(root)) {
    for (let parent = root.parentElement; parent; parent = parent.parentElement) {
      if (parent.matches(formatted)) root = parent;
    }
  }
  if (!Array.isArray(root) && !root.matches(formatted) && !root.querySelector(formatted)) return { text: plain, links };

  function read(node: Node): string {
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
    const text = Array.from(el.childNodes, read).join('');
    if (!text.trim()) return text;
    if (el.matches('strong,b')) return `<strong>${text}</strong>`;
    if (el.matches(headings)) return `<${el.localName}>${text}</${el.localName}>\n`;
    if (el.matches('a[href]')) {
      const url = URL.parse(el.getAttribute('href')!, el.baseURI);
      if (url && ['https:', 'http:'].includes(url.protocol)) {
        const id = links.push(url.href);
        return `<a${id}>${text}</a${id}>`;
      }
    }
    return el.matches('p,li,div,blockquote') ? text + '\n' : text;
  }

  const text = (Array.isArray(root) ? root.map(read).join('') : read(root)).trim();
  // Never include hidden content or text outside the actual selection.
  if (text.replace(marker, '').replace(/\s/g, '') !== plain.replace(/\s/g, '')) {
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
  link.style.cssText = 'text-decoration:underline;text-underline-offset:.18em';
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
      if (parent.tag === tag) stack.pop();
      continue;
    }

    const element = createElement(parent.element, tag, links);
    if (!element) continue;
    parent.element.append(element);
    stack.push({ tag, element });
  }
  if (stack.length > 1) {
    // An unclosed link must not turn the rest of the paragraph into a link.
    target.textContent = text.replace(marker, '');
    return;
  }
  target.append(text.slice(offset));
}
