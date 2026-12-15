<script lang="ts">
  import { onMount } from 'svelte';
  import { browser } from 'wxt/browser';
  import { readSource, renderTranslation, type Source } from './format';
  import { languages, type Language } from './language';
  import { createPageTranslator, requestTranslation, type NoticeAction } from './page';
  import { theme } from './theme';

  const isTop = window === window.top;
  let { host }: { host: HTMLElement } = $props();
  let selection: Source = { text: '', links: [] };
  let anchor: Node | null = null;
  let panel = $state<'button' | 'loading' | 'result' | 'error'>();
  let content = $state('');
  let target = $state<Language>();
  let notice = $state('');
  let noticeAction = $state<NoticeAction>();
  let noticeFromFrame = false;
  let x = $state(0);
  let y = $state(0);
  let height = $state(0);
  let width = $state(0);
  let viewportWidth = $state(window.innerWidth);
  let viewportHeight = $state(window.innerHeight);
  let timer: ReturnType<typeof setTimeout>;
  let request = 0;

  function showNotice(message: string, action?: NoticeAction, fromFrame = false) {
    clearTimeout(timer);
    notice = message;
    noticeAction = action;
    noticeFromFrame = fromFrame;
    timer = setTimeout(() => {
      notice = '';
      noticeAction = undefined;
      noticeFromFrame = false;
    }, action === 'settings' ? 8000 : action ? 5500 : 1800);
  }

  const page = createPageTranslator(document, (message, action) => {
    if (isTop) return showNotice(message, action);
    void browser.runtime.sendMessage({ type: 'notice', message, action }).then(
      (res) => { if (!res?.ok) showNotice(message, action); },
      () => showNotice(message, action),
    );
  });

  onMount(() => {
    function onMessage(
      message: { type: string; target?: Language; message?: string; action?: NoticeAction; fromFrame?: boolean },
      _sender: unknown,
      respond: (value?: unknown) => void,
    ) {
      if (message.type === 'restore' && isTop) {
        respond(page.restore());
      } else if (message.type === 'restore-frame' && !isTop) {
        if (page.restore()) respond(true);
      } else if (message.type === 'translate' && message.target && isTop) {
        const started = page.canToggle();
        if (started) void page.toggle(message.target);
        respond(started);
      } else if (message.type === 'translate-frame' && message.target && !isTop) {
        if (window.innerWidth >= 100 && window.innerHeight >= 100 && page.canToggle()) {
          void page.toggle(message.target);
          respond(true);
        }
      } else if (message.type === 'notice' && isTop && message.message) {
        showNotice(message.message, message.action, Boolean(message.fromFrame));
        respond({ ok: true });
      } else if (message.type === 'retranslate-frame' && !isTop) {
        void page.retranslate();
      }
    }
    browser.runtime.onMessage.addListener(onMessage);
    return () => {
      browser.runtime.onMessage.removeListener(onMessage);
      page.clear();
      clearTimeout(timer);
    };
  });

  function close() {
    request++;
    panel = undefined;
    notice = '';
    noticeAction = undefined;
    noticeFromFrame = false;
    selection = { text: '', links: [] };
    anchor = null;
  }

  function select(event: MouseEvent) {
    if (event.button !== 0 || event.composedPath().includes(host)) return;
    const range = window.getSelection();
    if (!range?.rangeCount || range.isCollapsed) return;
    const target = range.anchorNode?.parentElement;
    if (target?.isContentEditable || target?.closest('input, textarea') ||
      document.activeElement?.matches('input, textarea')) return;
    const text = range.toString().trim();
    if (!text) return;
    anchor = range.anchorNode;
    const selected = range.getRangeAt(0);
    const root = selected.commonAncestorContainer;
    selection = readSource(root instanceof Element ? root : root.parentElement!, text, selected);
    const box = selected.getBoundingClientRect();
    x = event.clientX;
    y = Math.min(box.bottom, event.clientY + 22);
    panel = 'button';
  }

  async function translate() {
    const id = ++request;
    panel = 'loading';
    const result = await requestTranslation(selection.text, page.selectionContext(anchor));
    if (id !== request) return;
    if ('error' in result) {
      panel = 'error';
      content = result.error;
    } else {
      panel = 'result';
      target = result.target;
      content = result.text;
    }
  }

  function settings() {
    close();
    void browser.runtime.sendMessage({ type: 'settings' });
  }

  function retranslate() {
    const fromFrame = noticeFromFrame;
    notice = '';
    noticeAction = undefined;
    noticeFromFrame = false;
    if (fromFrame) void browser.runtime.sendMessage({ type: 'retranslate' });
    else void page.retranslate();
  }

  let left = $derived(Math.max(10, Math.min(x - 16, viewportWidth - width - 10)));
  let top = $derived(y + height + 20 <= viewportHeight ? y + 10 : Math.max(10, y - height - 40));
</script>

<svelte:window
  bind:innerWidth={viewportWidth} bind:innerHeight={viewportHeight}
  onmousedowncapture={(e) => { if (!e.composedPath().includes(host)) close(); }}
  onmouseupcapture={select}
  onkeydown={(e) => { if (e.key === 'Escape') close(); }}
  onscroll={() => { if (panel === 'button') close(); }}
/>

{#if panel}
  <div class="anchor" data-ooze-theme={$theme} style:left="{left}px" style:top="{top}px"
    bind:offsetWidth={width} bind:offsetHeight={height}>
    {#if panel === 'button'}
      <button class="translate" onmousedown={(e) => e.preventDefault()} onclick={translate}>
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="M3 6h12M9 3v3m3 0c0 5-4 10-9 12M5 9c1 3 3 5 6 7m1 5 4.5-11L21 21m-7-4h5" />
        </svg>
        翻译
      </button>
    {:else}
      <section aria-label="划词翻译" lang="zh-CN">
        <header>
          <b>Ooze</b>
          {#if panel === 'result' && target}<span>{languages[target].label}</span>{/if}
          <button aria-label="关闭" onclick={close}>
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18" /></svg>
          </button>
        </header>
        {#if panel === 'result'}
          <div role="status" lang={target} {@attach (node) => renderTranslation(node, content, selection.links)}></div>
        {:else}
          <div role="status">{panel === 'loading' ? '正在翻译…' : content}</div>
        {/if}
        {#if panel === 'error'}<button class="settings" onclick={settings}>打开设置</button>{/if}
      </section>
    {/if}
  </div>
{/if}
{#if notice}
  <div class="notice" data-ooze-theme={$theme} role="status">{notice}
    {#if noticeAction === 'settings'}
      <button class="settings" onclick={settings}>打开设置</button>
    {:else if noticeAction === 'retranslate'}
      <button class="settings" onclick={retranslate}>重新翻译</button>
    {/if}
  </div>
{/if}

<style>
  .anchor, .notice {
    position: fixed;
    z-index: 2147483647;
    font: 14px/1.6 system-ui, sans-serif;
    color: light-dark(#172e26, #edf6ef);
    direction: ltr;
    text-align: left;
  }
  button {
    all: unset;
    cursor: pointer;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    border-radius: 8px;
  }
  button:focus-visible { outline: 2px solid #36a685; outline-offset: 2px; }
  svg { width: 18px; height: 18px; fill: none; stroke: currentColor; stroke-width: 1.8; stroke-linecap: round; stroke-linejoin: round; }
  .translate, .notice {
    padding: 7px 13px;
    gap: 7px;
    background: light-dark(#105648, #185f4e);
    color: white;
    font-weight: 550;
    box-shadow: 0 3px 12px #102a2430;
  }
  .translate:hover { background: light-dark(#19745c, #217860); }
  .translate svg { color: #b9ed93; }
  section {
    box-sizing: border-box;
    width: min(350px, 100vw - 20px);
    padding: 14px 18px 18px;
    background: var(--panel);
    border: 1px solid var(--border);
    border-radius: 15px;
    box-shadow: 0 10px 40px #112f2624, 0 2px 8px #112f260a;
  }
  header { display: flex; align-items: center; gap: 10px; margin: 0 -5px 9px 0; }
  b { color: var(--accent); font: bold 18px Arial, sans-serif; letter-spacing: -.6px; }
  span { font-size: 12px; color: var(--muted); }
  header button { margin-left: auto; width: 26px; height: 26px; color: var(--muted); }
  header button:hover { background: light-dark(#edf5ef, #2c3d36); }
  section div {
    font-size: 16px;
    line-height: 1.75;
    max-height: min(360px, 55vh);
    overflow: auto;
    overflow-wrap: anywhere;
    white-space: pre-wrap;
    user-select: text;
  }
  section :global(a) { color: var(--accent); }
  .settings { text-decoration: underline; margin-top: 8px; }
  .notice {
    bottom: 24px;
    left: 50%;
    transform: translateX(-50%);
    border-radius: 10px;
    width: max-content;
    max-width: 80vw;
    padding: 10px 16px;
  }
  .notice .settings { margin: 0 0 0 12px; }
</style>
