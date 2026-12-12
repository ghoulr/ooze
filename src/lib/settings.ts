import { storage } from 'wxt/utils/storage';
import type { Language } from './language';
import type { Thinking } from './thinking';

export interface Settings {
  apiBase: string;
  apiKey: string;
  model: string;
  targetLanguage?: Language;
  thinking?: Thinking;
}

export const preferences = storage.defineItem<Settings>('local:settings', {
  fallback: { apiBase: 'https://api.openai.com/v1', apiKey: '', model: '' },
});
