import { expect, test } from 'bun:test';
import { prepareArticle, translateArticle } from '../src/lib/article';

const article = ['Title', ...Array.from({ length: 7 }, (_, i) => `Paragraph ${i} `.repeat(80))];

test('starts three single requests and fills the first free slot with a batch', async () => {
  const texts = ['Title', 'First', 'Second', 'Third', 'Fourth', 'x'.repeat(5100)];
  const calls: number[][] = [];
  const contexts = new Set<string>();
  const gates = texts.map(() => Promise.withResolvers<boolean>());
  const done = translateArticle(prepareArticle(texts), (indices, context) => {
    calls.push(indices);
    contexts.add(context);
    return gates[indices[0]!]!.promise;
  });

  expect(calls).toEqual([[0], [1], [2]]);
  gates[1]!.resolve(true);
  await gates[1]!.promise;
  expect(calls).toEqual([[0], [1], [2], [3, 4]]);
  gates.forEach(gate => gate.resolve(true));
  await done;
  expect(calls.flat()).toEqual([0, 1, 2, 3, 4, 5]);
  expect([...contexts]).toEqual([texts.join('\n\n')]);
});

test('cancelling the opening requests prevents later batches and context groups', async () => {
  const calls: number[][] = [];
  await translateArticle(prepareArticle([...article, 'y'.repeat(16_000)]), async indices => {
    calls.push(indices);
    return false;
  });
  expect(calls).toEqual([[0], [1], [2]]);
});

test('long documents split between paragraphs without changing target indices', async () => {
  const texts = ['a', 'b', 'c', 'd'].map((letter) => letter.repeat(7000));
  const contextByIndex: string[] = [];
  await translateArticle(prepareArticle(texts), async (indices, context) => {
    for (const i of indices) contextByIndex[i] = context;
    return true;
  });
  const first = texts.slice(0, 2).join('\n\n');
  const second = texts.slice(2).join('\n\n');
  expect(contextByIndex).toEqual([first, first, second, second]);
});

test('a long opening paragraph does not block independent workers', async () => {
  const first = Promise.withResolvers<boolean>();
  const calls: number[] = [];
  const done = translateArticle(prepareArticle(article.slice(1)), async (indices) => {
    calls.push(...indices);
    return first.promise;
  });
  expect(calls).toEqual([0, 1, 2]);
  first.resolve(false);
  await done;
  expect(calls).toHaveLength(3);
});

test('packs adjacent short paragraphs, respecting both limits and keeping long ones intact', async () => {
  const texts = [...Array<string>(12).fill('A short note.'), 'x'.repeat(1300), 'a'.repeat(600), 'b'.repeat(600), 'end'];
  const requests: number[][] = [];
  await translateArticle(prepareArticle(texts), async (indices, context) => {
    expect(context).toBe(texts.join('\n\n'));
    requests.push(indices);
    return true;
  });
  expect(requests).toEqual([[0], [1], [2], [3, 4, 5, 6, 7, 8, 9, 10], [11], [12], [13, 14], [15]]);
});

test('later context groups start with batched work', async () => {
  const requests: number[][] = [];
  const texts = ['Title', 'Intro', 'a'.repeat(15_990), 'First note', 'Second note'];
  await translateArticle(prepareArticle(texts), async indices => {
    requests.push(indices);
    return true;
  });
  expect(requests).toEqual([[0], [1], [2], [3, 4]]);
});
