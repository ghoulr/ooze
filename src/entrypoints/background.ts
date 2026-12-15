import { pageCache } from '@/lib/cache';
import { browserLanguage, type Language } from '@/lib/language';
import { preferences, type Settings } from '@/lib/settings';
import { translate, type Translation } from '@/lib/translate';

function targetLanguage(settings: Settings) {
  return settings.targetLanguage ?? browserLanguage(browser.i18n.getUILanguage());
}

async function requestTranslation(text: string | string[], context: string, target?: Language): Promise<Translation> {
  const settings = await preferences.getValue();
  if (!settings.model) {
    await browser.runtime.openOptionsPage();
    return { error: '请先配置翻译模型。' };
  }
  return translate({ ...settings, targetLanguage: target ?? targetLanguage(settings) }, text, context);
}

export default defineBackground(() => {
  const action = browser.action ?? browser.browserAction;
  const manifest = browser.runtime.getManifest();
  const defaultTitle = manifest.action?.default_title ?? manifest.browser_action?.default_title ?? '';
  action.onClicked.addListener(async (tab) => {
    if (!tab.id) return;
    const settings = await preferences.getValue();
    if (!settings.model) return browser.runtime.openOptionsPage();
    let topRestored: boolean;
    try {
      topRestored = Boolean(await browser.tabs.sendMessage(tab.id, { type: 'restore' }, { frameId: 0 }));
    } catch {
      await action.setBadgeText({ tabId: tab.id, text: '!' });
      await action.setTitle({ tabId: tab.id, title: '请刷新网页后重试，浏览器内部页面不支持翻译' });
      return;
    }
    await action.setBadgeText({ tabId: tab.id, text: '' });
    await action.setTitle({ tabId: tab.id, title: defaultTitle });

    const frameRestored = await browser.tabs.sendMessage(tab.id, { type: 'restore-frame' }).catch(() => false);
    if (topRestored || frameRestored) return;

    const target = targetLanguage(settings);
    const topStarted = Boolean(await browser.tabs.sendMessage(tab.id, { type: 'translate', target }, { frameId: 0 }));
    if (topStarted) return;

    const frameStarted = await browser.tabs.sendMessage(tab.id, { type: 'translate-frame', target }).catch(() => false);
    if (!frameStarted) {
      await browser.tabs.sendMessage(tab.id, { type: 'notice', message: '没有找到需要翻译的正文' }, { frameId: 0 });
    }
  });

  browser.runtime.onMessage.addListener((message, sender, respond) => {
    if (message.type === 'settings') {
      void browser.runtime.openOptionsPage();
      return;
    }
    if (message.type === 'notice') {
      if (!sender.tab?.id) {
        respond({ ok: false });
        return;
      }
      browser.tabs.sendMessage(
        sender.tab.id,
        { type: 'notice', message: message.message, action: message.action, fromFrame: true },
        { frameId: 0 },
      ).then(() => respond({ ok: true }), () => respond({ ok: false }));
      return true;
    }
    if (message.type === 'retranslate') {
      if (sender.tab?.id) {
        void browser.tabs.sendMessage(sender.tab.id, { type: 'retranslate-frame' }).catch(() => {});
      }
      return;
    }
    if (message.type === 'cache:get') {
      if (sender.tab?.incognito) {
        respond({});
        return;
      }
      pageCache.read(message.url, message.target).then(respond, (error) => {
        console.error('Cache read failed', error);
        respond({});
      });
      return true;
    }
    if (message.type === 'cache:put') {
      if (sender.tab?.incognito) {
        respond({ ok: true });
        return;
      }
      pageCache.write(message.url, message.target, message.entries).then(() => respond({ ok: true }), (error) => {
        console.error('Cache write failed', error);
        respond({ ok: false });
      });
      return true;
    }
    if (message.type === 'cache:delete') {
      if (sender.tab?.incognito) {
        respond({ ok: true });
        return;
      }
      pageCache.remove(message.url, message.target).then(() => respond({ ok: true }), (error) => {
        console.error('Cache delete failed', error);
        respond({ ok: false });
      });
      return true;
    }
    if (message.type === 'cache:clear') {
      pageCache.clear().then(() => respond({ ok: true }), (error) => {
        console.error('Cache clear failed', error);
        respond({ ok: false });
      });
      return true;
    }
    if (message.type !== 'translate') return;

    requestTranslation(message.text, message.context, message.target).then(respond, (error) => {
      console.error('Translation failed', error);
      respond({ error: '无法获取译文，请检查 API Base、网络和接口响应。' });
    });
    return true;
  });
});
