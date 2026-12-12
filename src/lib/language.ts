export const languages = {
  'zh-CN': { label: '简体中文', name: 'Simplified Chinese' },
  'zh-TW': { label: '繁体中文', name: 'Traditional Chinese' },
  en: { label: '英语', name: 'English' },
  ja: { label: '日语', name: 'Japanese' },
  ko: { label: '韩语', name: 'Korean' },
  fr: { label: '法语', name: 'French' },
  de: { label: '德语', name: 'German' },
  es: { label: '西班牙语', name: 'Spanish' },
};

export type Language = keyof typeof languages;

export function browserLanguage(locale: string): Language {
  const tag = new Intl.Locale(locale);
  if (tag.language === 'zh') return tag.maximize().script === 'Hant' ? 'zh-TW' : 'zh-CN';
  return Object.hasOwn(languages, tag.language) ? tag.language as Language : 'zh-CN';
}
