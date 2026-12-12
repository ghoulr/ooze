import { defineConfig } from 'wxt';

export default defineConfig({
  srcDir: 'src',
  modules: ['@wxt-dev/module-svelte'],
  manifest: ({ browser }) => ({
    name: 'Ooze',
    description: '双语对照阅读，选中文字即点即译。',
    action: { default_title: '翻译网页 / 恢复原文' },
    permissions: ['storage'],
    host_permissions: ['http://*/*', 'https://*/*'],
    browser_specific_settings: browser === 'firefox' ? {
      gecko: {
        id: 'ooze@local',
        data_collection_permissions: { required: ['websiteContent'] },
      },
    } : undefined,
  }),
  webExt: { disabled: process.env.WXT_MANUAL === '1' },
});
