import { storage } from 'wxt/utils/storage';
import type { Thinking } from './thinking';

export interface Settings {
  apiBase: string;
  apiKey: string;
  model: string;
  thinking?: Thinking;
}

export const preferences = storage.defineItem<Settings>('local:settings', {
  fallback: { apiBase: 'https://api.openai.com/v1', apiKey: '', model: '' },
});
