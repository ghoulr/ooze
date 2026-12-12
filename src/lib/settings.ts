import { storage } from 'wxt/utils/storage';

export interface Settings {
  apiBase: string;
  apiKey: string;
  model: string;
}

export const preferences = storage.defineItem<Settings>('local:settings', {
  fallback: { apiBase: 'https://api.openai.com/v1', apiKey: '', model: '' },
});
