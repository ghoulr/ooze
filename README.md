# Ooze

给 Ardia 和 Chrome 用的双语阅读扩展，基于 WXT、Svelte 和 TypeScript。当前译文为简体中文。

- **网页翻译**　点击工具栏的 Ooze 图标，译文逐段出现在原文下方。再次点击可停止后续请求并恢复原文。
- **划词翻译**　用鼠标选中文字，点击选区旁的「翻译」。点击浮窗外部或按 Esc 关闭。

## 安装

```sh
bun install
bun run build
```

在 Ardia 或 Chrome 地址栏打开 `chrome://extensions/`，开启开发者模式，点击「加载已解压的扩展程序」，选择 `.output/chrome-mv3`。固定工具栏图标后刷新已打开的网页。

修改代码后重新构建，在浏览器中重新加载扩展并刷新网页。

## 配置

首次点击扩展图标会打开设置页。以后可以右键点击图标，选择「选项」。

| 配置 | 说明 |
| --- | --- |
| API Base | 例如 `https://api.openai.com/v1` 或 `http://localhost:11434/v1`。也可以填写完整的 `/chat/completions` 地址 |
| API Key | 使用 Bearer 认证。本地接口无需认证时可留空 |
| 模型名称 | 点击「同步模型」从列表选择支持文本对话的模型，也可以手动输入模型 ID |
| 思考强度 | 日常翻译建议关闭思考。选择「接口默认」时不传思考参数 |

已有配置时，打开设置页会自动请求 `GET /models`。同步不会替换当前模型。列表可能包含图片、音频等不支持对话的模型。

思考档位由扩展按接口和模型提供，模型列表通常不包含这项信息。百炼 DeepSeek V4 默认关闭思考，其他配置默认沿用接口设置。百炼使用 `enable_thinking` 控制开关，其他 OpenAI 兼容接口用 `reasoning_effort: "none"` 请求关闭。若模型不支持所选参数，改用「接口默认」。

配置保存在当前浏览器的扩展本地存储中，密钥未加密。点击翻译后，扩展后台会将正文段落或选中文字发送给指定的接口。划选文字本身不会发起请求。

网页翻译处理点击时页面中已有的正文，每段单独请求，最多并发 3 个。接口报错时停止队列并保留已显示的译文。浏览器内部页面和禁止扩展运行的页面不支持翻译。

## 开发与验证

| 命令 | 用途 |
| --- | --- |
| `bun run dev:ardia` | 启动热更新，首次在 Ardia 手动加载 `.output/chrome-mv3-dev` |
| `bun run dev` | 启动 WXT 并自动打开 Chrome |
| `bun check` | 依次运行 Oxlint、Svelte 和 TypeScript 检查、测试 |
| `bun test` | 运行 `tests/` 下的接口和构建测试，可加 `--watch` 监听变更 |
| `bun run zip` | 在 `.output` 下生成发布压缩包 |

Firefox 和 Edge 保留单独的开发、构建和打包命令，在 `dev`、`build` 或 `zip` 后加 `:firefox` 或 `:edge` 即可。
