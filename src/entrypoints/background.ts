import { preferences } from '@/lib/settings';
import { translate, type Translation } from '@/lib/translate';

async function requestTranslation(text: string | string[], context: string): Promise<Translation> {
  const settings = await preferences.getValue();
  if (!settings.model) {
    await browser.runtime.openOptionsPage();
    return { error: '请先配置翻译模型。' };
  }
  return translate(settings, text, context);
}

export default defineBackground(() => {
  const action = browser.action ?? browser.browserAction;
  action.onClicked.addListener(async (tab) => {
    if (!tab.id) return;
    if (!(await preferences.getValue()).model) return browser.runtime.openOptionsPage();
    try {
      await browser.tabs.sendMessage(tab.id, { type: 'toggle' });
    } catch {
      await action.setBadgeText({ tabId: tab.id, text: '!' });
      await action.setTitle({ tabId: tab.id, title: '请刷新网页后重试，浏览器内部页面不支持翻译' });
    }
  });

  browser.runtime.onMessage.addListener((message, _sender, respond) => {
    if (message.type === 'settings') {
      void browser.runtime.openOptionsPage();
    }
    if (message.type !== 'translate') return;

    requestTranslation(message.text, message.context).then(respond, (error) => {
      console.error('Translation failed', error);
      respond({ error: '无法获取译文，请检查 API Base、网络和接口响应。' });
    });
    return true;
  });
});
