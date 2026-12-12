import { expect, test } from 'bun:test';
import { translateArticle } from '../src/lib/article';

const article = ['Title', ...Array.from({ length: 7 }, (_, i) => `Paragraph ${i} `.repeat(80))];

test('the first translation primes a stable article before bounded parallel work', async () => {
  const first = Promise.withResolvers<boolean>();
  const calls: number[] = [];
  const contexts = new Set<string>();
  let active = 0;
  let peak = 0;
  const done = translateArticle(article, async (index, context) => {
    calls.push(index);
    contexts.add(context);
    if (!index) return first.promise;
    peak = Math.max(peak, ++active);
    await Promise.resolve();
    active--;
    return true;
  });

  expect(calls).toEqual([0]);
  first.resolve(true);
  await done;
  expect(calls).toEqual(article.map((_, index) => index));
  expect(peak).toBe(3);
  expect(contexts.size).toBe(1);
  expect(JSON.parse([...contexts][0]!)).toEqual(article);
});

test('cancelling during the first request prevents fan-out', async () => {
  const calls: number[] = [];
  await translateArticle(article, async (index) => {
    calls.push(index);
    return false;
  });
  expect(calls).toEqual([0]);
});

test('long documents split between paragraphs without changing target indices', async () => {
  const texts = ['a', 'b', 'c', 'd'].map((letter) => letter.repeat(7000));
  const contextByIndex: string[][] = [];
  await translateArticle(texts, async (index, context) => {
    contextByIndex[index] = JSON.parse(context);
    return true;
  });
  expect(contextByIndex).toEqual([texts.slice(0, 2), texts.slice(0, 2), texts.slice(2), texts.slice(2)]);
});

test('a long opening paragraph does not block independent workers', async () => {
  const first = Promise.withResolvers<boolean>();
  const calls: number[] = [];
  const done = translateArticle(article.slice(1), async (index) => {
    calls.push(index);
    return first.promise;
  });
  expect(calls).toEqual([0, 1, 2]);
  first.resolve(false);
  await done;
  expect(calls).toHaveLength(3);
});
