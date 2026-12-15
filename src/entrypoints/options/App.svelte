<script lang="ts">
  import { onMount } from 'svelte';
  import { storage } from 'wxt/utils/storage';
  import logo from '@/assets/ooze.svg';
  import { listModels } from '@/lib/api';
  import { browserLanguage, languages } from '@/lib/language';
  import { preferences, type Settings } from '@/lib/settings';
  import { theme, themePreference, themes } from '@/lib/theme';
  import { thinkingModes, type Thinking } from '@/lib/thinking';
  import { messages } from './messages';

  type LanguageChoice = 'auto' | keyof typeof messages;
  const languagePreference = storage.defineItem<LanguageChoice>('local:optionsLanguage', { fallback: 'auto' });
  const browserLocale = browser.i18n.getUILanguage();
  const automatic = browserLanguage(browserLocale);
  const defaultLocale = new Intl.Locale(browserLocale).language === 'zh' ? 'zh-CN' : 'en';
  let choice = $state<LanguageChoice>('auto');
  let locale = $derived(choice === 'auto' ? defaultLocale : choice);
  let t = $derived(messages[locale]);
  let languageName = $derived<'name' | 'label'>(locale === 'en' ? 'name' : 'label');
  let settings = $state<Settings>();
  let reveal = $state(false);
  let status = $state<'storageHint' | 'savedHint' | 'saveFailed'>('storageHint');
  let cacheStatus = $state<'cacheHint' | 'cacheCleared' | 'cacheClearFailed'>('cacheHint');
  let clearingCache = $state(false);
  let models = $state<string[]>([]);
  let syncing = $state(false);
  let syncError = $state<'noModels' | 'syncFailed'>();
  let modes = $derived(settings ? thinkingModes(settings) : []);
  let revision = 0;

  $effect(() => {
    document.documentElement.lang = locale;
    document.documentElement.dataset.oozeTheme = $theme;
  });

  onMount(async () => {
    [choice, settings] = await Promise.all([languagePreference.getValue(), preferences.getValue()]);
    if (settings.model) void syncModels();
  });

  async function changeLanguage(value: LanguageChoice) {
    await languagePreference.setValue(value);
    choice = value;
  }

  function resetModels() {
    revision++;
    models = [];
    syncing = false;
    syncError = undefined;
  }

  async function syncModels() {
    if (!settings) return;
    const id = ++revision;
    syncing = true;
    syncError = undefined;
    try {
      const ids = await listModels({ apiBase: settings.apiBase.trim(), apiKey: settings.apiKey.trim() });
      if (id !== revision) return;
      models = ids;
      if (!ids.length) syncError = 'noModels';
    } catch {
      if (id === revision) syncError = 'syncFailed';
    } finally {
      if (id === revision) syncing = false;
    }
  }

  function edited(event: Event) {
    status = 'storageHint';
    const { id } = event.target as HTMLElement;
    if (id === 'base' || id === 'key') resetModels();
    if (settings && (id === 'model' || id === 'base')) settings.thinking = undefined;
  }

  async function clearCache() {
    clearingCache = true;
    try {
      const result = await browser.runtime.sendMessage({ type: 'cache:clear' });
      cacheStatus = result?.ok ? 'cacheCleared' : 'cacheClearFailed';
    } catch {
      cacheStatus = 'cacheClearFailed';
    } finally {
      clearingCache = false;
    }
  }

  async function save(event: SubmitEvent) {
    event.preventDefault();
    if (!settings) return;
    try {
      await preferences.setValue({
        apiBase: settings.apiBase.trim(),
        apiKey: settings.apiKey.trim(),
        model: settings.model.trim(),
        targetLanguage: settings.targetLanguage,
        thinking: settings.thinking ?? modes[0],
      });
      status = 'savedHint';
    } catch {
      status = 'saveFailed';
    }
  }
</script>

<svelte:head><title>{t.title} · Ooze</title></svelte:head>

<main hidden={!settings}>
  <header>
    <img src={logo} width="36" height="36" alt="" />Ooze
    <label class="language">
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <circle cx="12" cy="12" r="9" />
        <ellipse cx="12" cy="12" rx="4" ry="9" />
        <path d="M3 12h18" />
      </svg>
      <select aria-label={t.language} value={choice}
        onchange={(event) => changeLanguage(event.currentTarget.value as LanguageChoice)}>
        <option value="auto">{t.followBrowser}</option>
        <option lang="zh-CN" value="zh-CN">简体中文</option>
        <option lang="en" value="en">English</option>
      </select>
    </label>
    <div class="theme" role="group" aria-label={t.theme}>
      {#each themes as mode}
        <button type="button" title={t.themes[mode]} aria-label={t.themes[mode]}
          aria-pressed={$theme === mode} onclick={() => themePreference.setValue(mode)}>
          <svg viewBox="0 0 24 24" aria-hidden="true">
            {#if mode === 'system'}
              <rect x="3" y="4" width="18" height="13" rx="2" />
              <path d="M12 17v3m-4 0h8" />
            {:else if mode === 'light'}
              <circle cx="12" cy="12" r="4" />
              <path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5" />
            {:else}
              <path d="M20.5 14A9 9 0 0 1 10 3.5 9 9 0 1 0 20.5 14Z" />
            {/if}
          </svg>
        </button>
      {/each}
    </div>
  </header>
  <h1>{t.title}</h1>
  <p>{t.intro}</p>

  {#if settings}
    <form onsubmit={save} oninput={edited}>
      <label for="target">{t.target}</label>
      <select id="target" bind:value={settings.targetLanguage}>
        <option value={undefined}>{t.automatic(languages[automatic][languageName])}</option>
        {#each Object.entries(languages) as [code, language]}
          <option value={code}>{language[languageName]}</option>
        {/each}
      </select>
      <p class="hint">{t.targetHint}</p>
      <label for="base">API Base</label>
      <input id="base" type="url" required pattern="https?://.+" placeholder="https://api.openai.com/v1"
        spellcheck="false" bind:value={settings.apiBase} />
      <label for="key">API Key</label>
      <div class="secret">
        <input id="key" type={reveal ? 'text' : 'password'} autocomplete="off" spellcheck="false"
          placeholder={t.keyPlaceholder} bind:value={settings.apiKey} />
        <button type="button" aria-label={reveal ? t.hideKey : t.showKey} onclick={() => reveal = !reveal}>
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z" />
            <circle cx="12" cy="12" r="3" />
            {#if reveal}<path d="M3 3l18 18" />{/if}
          </svg>
        </button>
      </div>
      <div class="model-label">
        <label for="model">{t.model}</label>
        {#if models.length}
          <button type="button" onclick={resetModels}>{t.manual}</button>
        {/if}
        <button type="button" disabled={syncing || !settings.apiBase.trim()} onclick={syncModels}>
          {syncing ? t.syncing : models.length ? t.refresh : t.sync}
        </button>
      </div>
      {#if models.length}
        <select id="model" required bind:value={settings.model}>
          {#if !settings.model}
            <option value="" disabled>{t.chooseModel}</option>
          {:else if !models.includes(settings.model)}
            <option value={settings.model}>{t.customModel(settings.model)}</option>
          {/if}
          {#each models as id}
            <option value={id}>{id}</option>
          {/each}
        </select>
      {:else}
        <input id="model" required pattern=".*\S.*" placeholder={t.modelPlaceholder} spellcheck="false" bind:value={settings.model} />
      {/if}
      {#if syncError}<p class="error" role="alert">{t[syncError]}</p>{/if}
      <label for="thinking">{t.thinking}</label>
      <select id="thinking" value={settings.thinking ?? modes[0]}
        onchange={(event) => settings!.thinking = event.currentTarget.value as Thinking}>
        {#each modes as mode}
          <option value={mode}>{t.thinkingLabels[mode]}</option>
        {/each}
      </select>
      <p class="hint">{t.thinkingHint}</p>
      <footer>
        <span role="status">{t[status]}</span>
        <button class="save" type="submit">{status === 'savedHint' ? t.saved : t.save}</button>
      </footer>
    </form>
    <div class="cache">
      <span role="status">{t[cacheStatus]}</span>
      <button type="button" disabled={clearingCache} onclick={clearCache}>{t.clearCache}</button>
    </div>
  {/if}

  <section>
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <rect x="3" y="4" width="18" height="16" rx="3" />
      <path d="M3 9h18M7 14h10M7 17h6" />
    </svg>
    <p><strong>{t.page}</strong>{t.pageHint}</p>
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M5 3h5M5 21h5M7.5 3v18M14 6h7M14 12h5M14 18h7" />
    </svg>
    <p><strong>{t.selection}</strong>{t.selectionHint}</p>
  </section>
</main>

<style>
  :global(body) {
    --field: light-dark(white, #121c19);
    margin: 0;
    background: light-dark(#f6f7f3, #0e1513);
    color: light-dark(#192e27, #edf6ef);
    font: 14px/1.6 system-ui, sans-serif;
  }
  main { width: min(504px, 100% - 40px); margin: clamp(24px, 6vh, 72px) auto 36px; }
  header { display: flex; flex-wrap: wrap; align-items: center; gap: 10px; font: bold 26px Arial, sans-serif; letter-spacing: -1px; }
  .language { position: relative; margin: 0 0 0 auto; color: var(--accent); font: 13px system-ui, sans-serif; letter-spacing: normal; }
  .language svg { position: absolute; left: 9px; top: 8px; pointer-events: none; }
  .language select { width: auto; height: 34px; padding-left: 31px; }
  .theme {
    display: flex;
    padding: 2px;
    border: 1px solid var(--border);
    border-radius: 9px;
    background: var(--field);
  }
  .theme button {
    display: grid;
    place-items: center;
    width: 32px;
    height: 28px;
    border-radius: 6px;
    background: transparent;
    color: var(--muted);
  }
  .theme button:hover { color: var(--accent); }
  .theme button[aria-pressed="true"] { background: light-dark(#dff2e8, #23483b); color: var(--accent); }
  @media (max-width: 440px) {
    header { display: grid; grid-template-columns: auto 1fr auto; }
    .language { grid-column: 1 / 3; margin-left: 0; }
  }
  h1 { margin: 32px 0 5px; font-size: 26px; }
  p { margin: 0; color: var(--muted); }
  form {
    padding: 26px;
    margin: 24px 0;
    background: var(--panel);
    border: 1px solid light-dark(#dfe5de, #2c3d36);
    border-radius: 18px;
    box-shadow: 0 4px 14px #233c2906;
  }
  label { display: block; margin-bottom: 7px; font-weight: 600; }
  form > label:not(:first-child), .model-label { margin-top: 19px; }
  .model-label { display: flex; flex-wrap: wrap; gap: 0 14px; align-items: baseline; }
  .model-label label { margin-right: auto; }
  .model-label button { background: none; padding: 0; color: var(--accent); font-size: 13px; }
  .model-label button:disabled { color: var(--muted); cursor: default; }
  .model-label button:enabled:hover { text-decoration: underline; }
  .hint, .error { font-size: 12px; margin-top: 7px; }
  .error { color: light-dark(#a43821, #ffa491); }
  input, select {
    --inset: 12px;
    box-sizing: border-box;
    background: var(--field);
    width: 100%;
    height: 44px;
    border: 1px solid var(--border);
    border-radius: 9px;
    padding: 0 var(--inset);
    font: inherit;
    color: inherit;
  }
  select { cursor: pointer; }
  @media (forced-colors: none) {
    select {
      appearance: none;
      padding-right: 34px;
      --chevron: transparent 40%, currentColor 40% 60%, transparent 60%;
      background-image: linear-gradient(45deg, var(--chevron)), linear-gradient(-45deg, var(--chevron));
      background-position: right calc(var(--inset) + 5px) center, right var(--inset) center;
      background-size: 5px 6px;
      background-repeat: no-repeat;
    }
  }
  input::placeholder { color: var(--muted); }
  input:focus, select:focus { outline: 3px solid light-dark(#e3f2ea, #23483b); border-color: var(--accent); }
  button:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
  .secret { position: relative; }
  #key { padding-right: 44px; }
  button { border: 0; cursor: pointer; font: inherit; }
  .secret button {
    position: absolute;
    right: 0;
    width: 44px;
    height: 44px;
    background: none;
    color: var(--muted);
  }
  svg { width: 18px; height: 18px; fill: none; stroke: currentColor; stroke-width: 1.7; stroke-linecap: round; vertical-align: middle; }
  footer { margin-top: 26px; display: flex; gap: 12px; align-items: center; justify-content: space-between; color: var(--muted); font-size: 13px; }
  .save { background: var(--accent); border-radius: 9px; color: light-dark(white, #0c3024); font-weight: 600; padding: 10px 20px; white-space: nowrap; }
  .save:hover { background: light-dark(#19745c, #a3f3d0); }
  .cache {
    margin: -10px 0 22px;
    padding: 0 6px;
    display: flex;
    gap: 12px;
    align-items: center;
    justify-content: space-between;
    color: var(--muted);
    font-size: 13px;
  }
  .cache button { background: none; padding: 0; color: var(--accent); white-space: nowrap; }
  .cache button:disabled { color: var(--muted); cursor: default; }
  .cache button:enabled:hover { text-decoration: underline; }
  section { display: grid; grid-template-columns: auto 1fr; align-items: center; gap: 12px 9px; font-size: 13px; color: var(--accent); }
  strong { margin-right: 10px; color: light-dark(#2e433c, #daebe3); }
</style>
