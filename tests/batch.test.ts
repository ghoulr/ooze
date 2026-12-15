import { expect, test } from 'bun:test';
import { decodeBatch, isOversized } from '../src/lib/batch';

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

test('flags extreme oversized replies without rejecting normal cross-language expansion', () => {
  expect(isOversized('<h1><a1>Title</a1></h1>', '长'.repeat(500))).toBe(true);
  expect(isOversized(
    '人工智能安全与对齐研究旨在确保强大的系统始终符合人类意图。',
    'Artificial intelligence safety and alignment research aims to ensure that powerful systems consistently remain aligned with human intent.',
  )).toBe(false);
});
