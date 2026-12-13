import { copyFile } from 'node:fs/promises';
import { join } from 'node:path';
import { defineConfig } from 'wxt';

const platforms: Record<string, string> = { chrome: 'Chromium', firefox: 'Firefox' };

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
  zip: { zipSources: false },
  hooks: {
    async 'zip:start'({ config }) {
      const platform = platforms[config.browser] ?? config.browser;
      config.zip.artifactTemplate = `Ooze-{{version}}-${platform}{{modeSuffix}}.zip`;
      for (const file of ['LICENSE', 'README.md']) {
        await copyFile(join(config.root, file), join(config.outDir, file));
      }
    },
  },
  webExt: { disabled: process.env.WXT_MANUAL === '1' },
});
