<script lang="ts">
  import { onMount } from 'svelte';
  import logo from '@/assets/ooze.svg';
  import { listModels } from '@/lib/api';
  import { preferences, type Settings } from '@/lib/settings';
  import { thinkingLabels, thinkingModes, type Thinking } from '@/lib/thinking';

  let settings = $state<Settings>();
  let reveal = $state(false);
  let saved = $state(false);
  let error = $state('');
  let models = $state<string[]>([]);
  let syncing = $state(false);
  let syncError = $state('');
  let modes = $derived(settings ? thinkingModes(settings) : []);
  let revision = 0;

  onMount(async () => {
    settings = await preferences.getValue();
    if (settings.model) void syncModels();
  });

  function resetModels() {
    revision++;
    models = [];
    syncing = false;
    syncError = '';
  }

  async function syncModels() {
    if (!settings) return;
    const id = ++revision;
    syncing = true;
    syncError = '';
    try {
      const ids = await listModels({ apiBase: settings.apiBase.trim(), apiKey: settings.apiKey.trim() });
      if (id !== revision) return;
      models = ids;
      if (!ids.length) syncError = '接口没有返回模型，请手动输入模型 ID。';
    } catch {
      if (id === revision) syncError = '无法获取模型列表，请检查接口和密钥，或手动输入模型 ID。';
    } finally {
      if (id === revision) syncing = false;
    }
  }

  function edited(event: Event) {
    saved = false;
    error = '';
    const { id } = event.target as HTMLElement;
    if (id === 'base' || id === 'key') resetModels();
    if (settings && (id === 'model' || id === 'base')) settings.thinking = undefined;
  }

  async function save(event: SubmitEvent) {
    event.preventDefault();
    if (!settings) return;
    try {
      await preferences.setValue({
        apiBase: settings.apiBase.trim(),
        apiKey: settings.apiKey.trim(),
        model: settings.model.trim(),
        thinking: settings.thinking ?? modes[0],
      });
      saved = true;
    } catch {
      error = '保存失败，请重新打开设置页后再试。';
    }
  }
</script>

<main>
  <header><img src={logo} width="36" height="36" alt="" />Ooze</header>
  <h1>翻译设置</h1>
  <p>连接兼容 OpenAI 的接口，将网页正文和选中文字翻译成简体中文。</p>

  {#if settings}
    <form onsubmit={save} oninput={edited}>
      <label for="base">API Base</label>
      <input id="base" type="url" required pattern="https?://.+" placeholder="https://api.openai.com/v1"
        spellcheck="false" bind:value={settings.apiBase} />
      <label for="key">API Key</label>
      <div class="secret">
        <input id="key" type={reveal ? 'text' : 'password'} autocomplete="off" spellcheck="false"
          placeholder="无需鉴权时可留空" bind:value={settings.apiKey} />
        <button type="button" aria-label={reveal ? '隐藏密钥' : '显示密钥'} onclick={() => reveal = !reveal}>
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z" />
            <circle cx="12" cy="12" r="3" />
            {#if reveal}<path d="M3 3l18 18" />{/if}
          </svg>
        </button>
      </div>
      <div class="model-label">
        <label for="model">模型名称</label>
        {#if models.length}
          <button type="button" onclick={resetModels}>手动输入</button>
        {/if}
        <button type="button" disabled={syncing || !settings.apiBase.trim()} onclick={syncModels}>
          {syncing ? '同步中…' : models.length ? '刷新列表' : '同步模型'}
        </button>
      </div>
      {#if models.length}
        <select id="model" required bind:value={settings.model}>
          {#if !settings.model}
            <option value="" disabled>请选择模型</option>
          {:else if !models.includes(settings.model)}
            <option value={settings.model}>{settings.model}（手动输入）</option>
          {/if}
          {#each models as id}
            <option value={id}>{id}</option>
          {/each}
        </select>
      {:else}
        <input id="model" required pattern=".*\S.*" placeholder="例如 gpt-4o-mini" spellcheck="false" bind:value={settings.model} />
      {/if}
      {#if syncError}<p class="error" role="alert">{syncError}</p>{/if}
      <label for="thinking">思考强度</label>
      <select id="thinking" value={settings.thinking ?? modes[0]}
        onchange={(event) => settings!.thinking = event.currentTarget.value as Thinking}>
        {#each modes as mode}
          <option value={mode}>{thinkingLabels[mode]}</option>
        {/each}
      </select>
      <p class="hint">日常翻译建议关闭思考。若模型不支持所选档位，请选「接口默认」。</p>
      <footer>
        <span role="status">{error || (saved ? '已保存，回到网页即可翻译。' : '配置仅保存在此浏览器中。')}</span>
        <button class="save" type="submit">{saved ? '已保存' : '保存设置'}</button>
      </footer>
    </form>
  {/if}

  <section>
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <rect x="3" y="4" width="18" height="16" rx="3" />
      <path d="M3 9h18M7 14h10M7 17h6" />
    </svg>
    <p><strong>双语阅读</strong>点击工具栏图标翻译正文，再点一次恢复原文。</p>
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M5 3h5M5 21h5M7.5 3v18M14 6h7M14 12h5M14 18h7" />
    </svg>
    <p><strong>划词翻译</strong>选中文字后，点击选区旁的「翻译」。</p>
  </section>
</main>

<style>
  :global(body) {
    margin: 0;
    background: #f6f7f3;
    color: #192e27;
    font: 14px/1.6 system-ui, sans-serif;
  }
  main { width: min(504px, 100% - 40px); margin: clamp(24px, 6vh, 72px) auto 36px; }
  header { display: flex; align-items: center; gap: 10px; font: bold 26px Arial, sans-serif; letter-spacing: -1px; }
  h1 { margin: 32px 0 5px; font-size: 26px; }
  p { margin: 0; color: #5a6a64; }
  form {
    padding: 26px;
    margin: 24px 0;
    background: white;
    border: 1px solid #dfe5de;
    border-radius: 18px;
    box-shadow: 0 4px 14px #233c2906;
  }
  label { display: block; margin-bottom: 7px; font-weight: 600; }
  form > label:not(:first-child), .model-label { margin-top: 19px; }
  .model-label { display: flex; gap: 14px; align-items: baseline; }
  .model-label label { margin-right: auto; }
  .model-label button { background: none; padding: 0; color: #166954; font-size: 13px; }
  .model-label button:disabled { color: #687872; cursor: default; }
  .model-label button:enabled:hover { text-decoration: underline; }
  .hint, .error { font-size: 12px; margin-top: 7px; }
  .error { color: #a43821; }
  input, select {
    box-sizing: border-box;
    background: white;
    width: 100%;
    height: 44px;
    border: 1px solid #d3dcd6;
    border-radius: 9px;
    padding: 0 12px;
    font: inherit;
    color: inherit;
  }
  input:focus, select:focus { outline: 3px solid #e3f2ea; border-color: #23765d; }
  .secret { position: relative; }
  #key { padding-right: 44px; }
  button { border: 0; cursor: pointer; font: inherit; }
  .secret button {
    position: absolute;
    right: 0;
    width: 44px;
    height: 44px;
    background: none;
    color: #63756c;
  }
  svg { width: 18px; height: 18px; fill: none; stroke: currentColor; stroke-width: 1.7; stroke-linecap: round; vertical-align: middle; }
  footer { margin-top: 26px; display: flex; gap: 12px; align-items: center; justify-content: space-between; color: #61716a; font-size: 13px; }
  .save { background: #105648; border-radius: 9px; color: white; font-weight: 600; padding: 10px 20px; white-space: nowrap; }
  .save:hover { background: #19745c; }
  section { display: grid; grid-template-columns: auto 1fr; align-items: center; gap: 12px 9px; font-size: 13px; color: #23765d; }
  strong { margin-right: 10px; color: #2e433c; }
</style>
