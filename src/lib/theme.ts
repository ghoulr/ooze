import { readable } from 'svelte/store';
import { storage } from 'wxt/utils/storage';
import './theme.css';

export const themes = ['system', 'light', 'dark'] as const;
type Theme = typeof themes[number];

export const themePreference = storage.defineItem<Theme>('local:theme', { fallback: 'system' });

export const theme = readable<Theme>('system', set => {
  void themePreference.getValue().then(set);
  return themePreference.watch(set);
});
