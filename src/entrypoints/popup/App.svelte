<script lang="ts">
  import { browser } from 'wxt/browser';

  const { name } = browser.runtime.getManifest();
</script>

<h1>{name}</h1>

<style>
  :global(html) {
    color-scheme: light dark;
  }

  h1 {
    min-width: 240px;
    margin: 1rem;
    font: 600 1.25rem system-ui, sans-serif;
  }
</style>
