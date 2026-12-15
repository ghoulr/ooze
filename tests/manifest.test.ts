import { expect, test } from 'bun:test';
import { build } from 'wxt';

test('the toolbar click reaches the worker without a popup intercepting it', async () => {
  const { manifest } = await build({ outDir: '.output/test' });

  expect(manifest.action).toBeDefined();
  expect(manifest.action?.default_popup).toBeUndefined();
  expect(manifest.background).toHaveProperty('service_worker');
  expect(manifest.options_ui?.open_in_tab).toBe(true);
  expect(manifest.content_scripts?.[0]?.matches).toEqual(['http://*/*', 'https://*/*']);
  expect(manifest.content_scripts?.[0]?.all_frames).toBe(true);
  expect(manifest.content_scripts?.[0]?.run_at).toBe('document_end');
  expect(manifest.permissions).toEqual(['storage']);
});
