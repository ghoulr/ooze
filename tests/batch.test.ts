import { expect, test } from 'bun:test';
import { decodeBatch } from '../src/lib/batch';

test('reordered translations retain their own IDs, unknown and repeated IDs never shift a result', () => {
  const reply = JSON.stringify([
    ['p3', '<a1>第三段</a1>'], ['p2', '重复'], ['p1', '第一段'], ['p2', '冲突'], ['p9', '无关'],
  ]);
  expect(decodeBatch('```json\n' + reply + '\n```', 4)).toEqual(['第一段', undefined, '<a1>第三段</a1>', undefined]);
});

test('unstructured or truncated responses cannot be pasted into a paragraph', () => {
  expect(decodeBatch('一段\n另一段', 2)).toEqual([]);
  expect(decodeBatch('[["p1","第一段"],', 2)).toEqual([]);
});
