import { defineConfig } from 'wxt';

export default defineConfig({
  srcDir: 'src',
  modules: ['@wxt-dev/module-svelte'],
  manifest: { name: 'Ooze' },
  webExt: { disabled: process.env.WXT_MANUAL === '1' },
});
