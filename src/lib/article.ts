const maxContextChars = 16_000;
const concurrency = 3;

function groupArticle(texts: string[]) {
  const groups: string[][] = [];
  let size = 0;
  for (const text of texts) {
    if (!groups.length || size + text.length > maxContextChars) {
      groups.push([]);
      size = 0;
    }
    groups.at(-1)!.push(text);
    size += text.length;
  }
  return groups;
}

export async function translateArticle(
  texts: string[],
  visit: (index: number, context: string) => Promise<boolean>,
) {
  let next = 0;
  for (const group of groupArticle(texts)) {
    const end = next + group.length;
    const context = group.length > 1 ? JSON.stringify(group) : '';

    // Prime a substantial prefix only when the first translation is short.
    if (group.length > concurrency && context.length >= 5_000 && group[0]!.length <= 160) {
      if (!(await visit(next++, context))) return;
    }

    let stopped = false;
    async function worker() {
      while (!stopped && next < end) {
        if (!(await visit(next++, context))) stopped = true;
      }
    }
    await Promise.all(Array.from({ length: concurrency }, worker));
    if (stopped) return;
  }
}
