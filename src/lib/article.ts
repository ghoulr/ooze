const maxContextChars = 16_000;
const maxBatchChars = 1_200;
const maxBatchSize = 8;
const concurrency = 3;

function groupBySize(indices: number[], texts: string[], limit: number, count = Infinity) {
  const groups: number[][] = [];
  let size = 0;
  for (const index of indices) {
    const length = texts[index]!.length;
    if (!groups.length || size + length > limit || groups.at(-1)!.length >= count) {
      groups.push([]);
      size = 0;
    }
    groups.at(-1)!.push(index);
    size += length;
  }
  return groups;
}

export function prepareArticle(texts: string[]) {
  const indices = texts.map((_, i) => i);
  const groups = groupBySize(indices, texts, maxContextChars).map(indices => ({
    indices,
    context: indices.map(i => texts[i]).join('\n\n'),
  }));
  return { texts, groups };
}

export async function translateArticle(
  { texts, groups }: ReturnType<typeof prepareArticle>,
  visit: (indices: number[], context: string) => Promise<boolean>,
  skip?: ReadonlySet<number>,
) {
  for (const { indices: raw, context } of groups) {
    const group = skip ? raw.filter(i => !skip.has(i)) : raw;
    if (!group.length) continue;
    // Start with one paragraph per worker, then batch the rest of the page.
    const opening = group.filter(i => i < concurrency);
    const batches = [
      ...opening.map(i => [i]),
      ...groupBySize(group.slice(opening.length), texts, maxBatchChars, maxBatchSize),
    ];
    let next = 0;
    let stopped = false;
    async function worker() {
      while (!stopped && next < batches.length) {
        if (!(await visit(batches[next++]!, context))) stopped = true;
      }
    }
    await Promise.all(Array.from({ length: concurrency }, worker));
    if (stopped) return;
  }
}
