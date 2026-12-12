import { expect, test } from 'bun:test';
import { build } from 'wxt';

test('the MV3 popup ships without access to websites', async () => {
  const { manifest } = await build({ outDir: '.output/test' });

  expect(manifest.manifest_version).toBe(3);
  expect(manifest.action?.default_popup).toBe('popup.html');
  expect(manifest.permissions ?? []).toEqual([]);
  expect(manifest.host_permissions ?? []).toEqual([]);
  expect(manifest.content_scripts ?? []).toEqual([]);
});
