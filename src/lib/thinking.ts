import type { Settings } from './settings';

export const thinkingLabels = {
  default: '接口默认',
  off: '关闭',
  on: '开启',
  low: '低',
  medium: '中',
  high: '高',
  max: '最高',
};

export type Thinking = keyof typeof thinkingLabels;

type Model = Pick<Settings, 'apiBase' | 'model'>;

function isBailian(base: string) {
  const host = URL.parse(base)?.hostname ?? '';
  return host.endsWith('.maas.aliyuncs.com') || /^dashscope(-[\w-]+)?\.aliyuncs\.com$/.test(host);
}

export function thinkingModes({ apiBase, model }: Model): Thinking[] {
  if (!isBailian(apiBase)) return ['default', 'off', 'low', 'medium', 'high'];
  if (model === 'deepseek-v4-pro') return ['off', 'high', 'max', 'default'];
  if (model.startsWith('deepseek-v4')) return ['off', 'low', 'high', 'max', 'default'];
  return ['default', 'off', 'on'];
}

export function thinkingParams(settings: Settings) {
  const mode = settings.thinking ?? thinkingModes(settings)[0];
  if (!mode || mode === 'default') return {};
  if (isBailian(settings.apiBase)) {
    if (mode === 'off' || mode === 'on') return { enable_thinking: mode === 'on' };
    return { enable_thinking: true, reasoning_effort: mode };
  }
  return { reasoning_effort: mode === 'off' ? 'none' : mode };
}
