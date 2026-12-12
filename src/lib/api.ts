import type { Settings } from './settings';

export function apiUrl(base: string, endpoint: 'models' | 'chat/completions') {
  const url = new URL(base);
  if (!['http:', 'https:'].includes(url.protocol)) throw new Error('Expected an HTTP(S) API base');
  const path = url.pathname.replace(/\/+$/, '').replace(/\/chat\/completions$/, '');
  url.pathname = `${path}/${endpoint}`;
  return url.href;
}

export function authHeaders(apiKey: string): Record<string, string> {
  return apiKey ? { Authorization: `Bearer ${apiKey}` } : {};
}

export async function listModels({ apiBase, apiKey }: Pick<Settings, 'apiBase' | 'apiKey'>) {
  const response = await fetch(apiUrl(apiBase, 'models'), {
    headers: authHeaders(apiKey),
    signal: AbortSignal.timeout(10_000),
    cache: 'no-store',
  });
  if (!response.ok) throw new Error(`Model list request failed (HTTP ${response.status})`);

  const { data } = await response.json();
  if (!Array.isArray(data)) throw new Error('Expected a model list');
  const ids = data.map((model) => model?.id).filter((id): id is string => typeof id === 'string' && !!id.trim());
  return [...new Set(ids)].sort();
}
