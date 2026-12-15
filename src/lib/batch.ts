import { stripMarkers } from './format';

function paragraphId(index: number) {
  return `p${index + 1}`;
}

export function encodeBatch(texts: string[]) {
  return JSON.stringify(texts.map((text, i) => [paragraphId(i), text]));
}

function parseArray(text: string): unknown[] | undefined {
  const value = text.replace(/^```(?:json)?\s*([\s\S]*?)\s*```$/i, '$1');
  if (!value.startsWith('[')) return;
  try {
    const rows: unknown = JSON.parse(value);
    if (Array.isArray(rows)) return rows;
  } catch (error) {
    if (!(error instanceof SyntaxError)) throw error;
  }
}

export function decodeBatch(text: string, count: number) {
  const translations = new Map<string, string | undefined>();
  const rows = parseArray(text);
  if (!rows) return [];
  for (const row of rows) {
    if (!Array.isArray(row) || typeof row[0] !== 'string') continue;
    const [id, value] = row;
    const valid = !translations.has(id) && row.length === 2 && typeof value === 'string';
    translations.set(id, valid ? value.trim() : undefined);
  }
  return Array.from({ length: count }, (_, i) => translations.get(paragraphId(i)));
}

export function isOversized(source: string, translated: string) {
  return stripMarkers(translated).trim().length > Math.max(400, stripMarkers(source).trim().length * 8);
}
