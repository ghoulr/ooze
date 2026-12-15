import { mount, unmount } from 'svelte';
import Overlay from '@/lib/Overlay.svelte';

export default defineContentScript({
  matches: ['http://*/*', 'https://*/*'],
  allFrames: true,
  runAt: 'document_end',
  cssInjectionMode: 'ui',
  async main(ctx) {
    const ui = await createShadowRootUi(ctx, {
      name: 'ooze-reader',
      position: 'inline',
      anchor: 'html',
      onMount: (target, _shadow, host) => mount(Overlay, { target, props: { host } }),
      onRemove: (app) => { if (app) void unmount(app); },
    });
    ui.mount();
  },
});
