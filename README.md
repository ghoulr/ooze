# Ooze

Ooze 是一款面向桌面浏览器的双语阅读扩展，基于 WXT、Svelte 和 TypeScript。模型自动识别原文语言，译文默认跟随浏览器界面语言。

- **网页翻译**　点击工具栏的 Ooze 图标，译文逐段出现在原文下方。再次点击可停止后续请求并恢复原文。
- **划词翻译**　用鼠标选中文字，点击选区旁的「翻译」。点击浮窗外部或按 Esc 关闭。

网页和划词译文都支持原文中的标题、粗体和链接。扩展用编号标记链接，在浏览器中还原原文的 HTTP 或 HTTPS 地址。

## 下载与安装

在 [GitHub Releases](https://github.com/ghoulr/ooze/releases) 的 **Assets** 中选择对应的 ZIP，解压到固定的专用文件夹。使用发布包无需安装 Node.js 或 Bun。GitHub 自动生成的 `Source code` 压缩包只包含源码。

| 浏览器 | 下载文件 | 安装方式 |
| --- | --- | --- |
| Chrome、Edge、Brave、Ardia 等支持加载本地扩展的 Chromium 浏览器 | `Ooze-<版本号>-Chromium.zip` | [加载已解压的扩展](#chromium) |
| Firefox 桌面版 | `Ooze-<版本号>-Firefox.zip` | [临时加载](#firefox)，重启浏览器后需重新加载 |
| Safari | 暂未提供 | 暂不支持 |

GitHub 上的 v0.1.1 只提供 Chromium 包，文件名为 `Ooze-0.1.1-Ardia-Chrome.zip`。如果暂时找不到 Firefox 包，可以[从源码构建](#从源码构建)。

### Chromium

1. 打开浏览器的扩展管理页。Chrome 使用 `chrome://extensions/`，Edge 使用 `edge://extensions/`，其他浏览器可从设置中打开「扩展程序」。
2. 开启「开发者模式」，点击「加载已解压的扩展程序」（Load unpacked），选择**直接包含 `manifest.json` 的文件夹**。
3. 确认 Ooze 已启用，将图标固定到工具栏。浏览器会直接读取该文件夹，安装后请勿移动或删除。

### Firefox

Firefox ZIP 未经 Mozilla 签名，适合临时试用。正式版 Firefox 需要签名才能长期安装。

1. 打开 `about:debugging#/runtime/this-firefox`，点击「临时载入附加组件」（Load Temporary Add-on）。
2. 选择解压目录中的 **`manifest.json` 文件**，确认 Ooze 出现在「临时扩展」列表中。
3. 重启 Firefox 后，如需继续使用，请重新执行以上步骤。

### 验证安装

刷新已打开的普通网页，首次点击 Ooze 图标会打开设置页。按[配置](#配置)填写 API Base、API Key 和模型名称，点击「保存设置」。回到网页选中文字，点击选区旁的「翻译」即可查看译文。

## 更新

1. 从 [GitHub Releases](https://github.com/ghoulr/ooze/releases) 下载同一平台的新版 ZIP，用解压后的文件覆盖原目录中的文件，确保 `manifest.json` 仍在原位置。**不要先卸载扩展**，以免丢失设置。
2. Chromium 在扩展管理页点击 Ooze 的「重新加载」。Firefox 在 `about:debugging#/runtime/this-firefox` 中点击「重新载入」。如果临时扩展已移除，按[Firefox 安装步骤](#firefox)重新加载。
3. 核对版本号和启用状态，刷新已打开的网页，再试一次划词翻译。

## 命令行与智能体

在 macOS 或 Linux 上，安装并登录 [GitHub CLI](https://cli.github.com/)，确认已安装 `unzip`。以下命令默认下载 Chromium 包，兼容 v0.1.1 的旧文件名。下载 Firefox 包时，将 `pattern` 改为 `'Ooze-*-Firefox.zip'`，并使用单独的目录，例如 `$HOME/Ooze-Firefox`。更新时请将 `dir` 设为原安装目录的绝对路径。

```sh
(
  set -e
  dir="$HOME/Ooze"
  pattern='Ooze-*-Chrom*.zip'
  tmp=$(mktemp -d)
  gh release download --repo ghoulr/ooze \
    --pattern "$pattern" --output "$tmp/Ooze.zip"
  unzip -tq "$tmp/Ooze.zip"
  unzip -oq "$tmp/Ooze.zip" -d "$dir"
  test -f "$dir/manifest.json"
  printf 'Extension directory: %s\n' "$dir"
)
```

命令只负责下载和解压。首次安装请按 [Chromium](#chromium) 或 [Firefox](#firefox) 的步骤在浏览器中加载。更新后请[重新加载扩展](#更新)并核对版本。

## 配置

要重新打开设置页，右键点击扩展图标，选择「选项」。

设置页右上角可切换简体中文和英文，选择后立即保存。默认跟随浏览器界面语言，中文浏览器显示简体中文，其余显示英文。切换设置页语言不会改变译文的目标语言。

设置页、划词浮窗和翻译提示默认跟随系统外观。可在设置页右上角选择浅色或深色，切换后立即生效并自动保存。网页正文和行间译文仍沿用网站配色。

| 配置 | 说明 |
| --- | --- |
| 目标语言 | 默认「自动」，跟随浏览器界面语言，暂不支持时使用简体中文。也可指定简体中文、繁体中文、英语、日语、韩语、法语、德语或西班牙语 |
| API Base | 例如 `https://api.openai.com/v1` 或 `http://localhost:11434/v1`。也可以填写完整的 `/chat/completions` 地址 |
| API Key | 使用 Bearer 认证。本地接口无需认证时可留空 |
| 模型名称 | 点击「同步模型」从列表选择支持文本对话的模型，也可以手动输入模型 ID |
| 思考强度 | 日常翻译建议关闭思考。选择「接口默认」时不传思考参数 |

网页和划词翻译共用目标语言。修改并保存后，下次翻译时生效。已显示译文的网页可先恢复原文，再重新翻译。

已有配置时，打开设置页会自动请求 `GET /models`。同步不会替换当前模型。列表可能包含图片、音频等不支持对话的模型。

思考档位由扩展按接口和模型提供，模型列表通常不包含这项信息。百炼 DeepSeek V4 默认关闭思考，其他配置默认沿用接口设置。百炼使用 `enable_thinking` 控制开关，其他 OpenAI 兼容接口用 `reasoning_effort: "none"` 请求关闭。若模型不支持所选参数，改用「接口默认」。

配置保存在当前浏览器的扩展本地存储中，密钥未加密。浏览器内部页面和禁止扩展运行的页面不支持翻译。

## 翻译上下文

首次点击工具栏图标或划词后的「翻译」按钮时，Ooze 在网页副本上使用 [Mozilla Readability](https://github.com/mozilla/readability) 识别正文，再将选中的段落对应回原网页。导航、侧栏和纯链接列表项等会被过滤，未选中的区域仍可手动划词翻译。正文识别依赖网页结构，可能漏掉部分内容。

正文中带有 `role="doc-noteref"` 或 `data-footnote-ref` 的页内链接会补充对应的可见脚注，同一条脚注只翻译一次。普通上标链接不会触发额外翻译。明确标记的参考文献列表会被过滤。

Ooze 保存一份待翻译正文的原文快照，按段落分成不超过约 16,000 个字符的上下文组。每次请求都把同组原文放在开头，末尾指定本次要翻译的段落。

整篇开头最多 3 个待译段落（含标题）各自发出请求，在同一上下文组内并发翻译。任一路返回后，立即接着翻译后面的段落。第 4 段起，同组内相邻短段合并请求，每批最多 8 段、约 1,200 个原文字符。单段超过限制时独立翻译，不拆句。扩展按编号把译文放回各自的原文下方。编号缺失或重复时只单独补译受影响的段落，整批格式无法解析时逐段补译。

上下文组依次处理，同时最多发出 3 个请求。组内请求共享相同的上下文前缀，每次仍会传输上下文，缓存命中与计费取决于模型服务。接口报错时停止队列并保留已显示的译文。

划选文字本身不会发起请求。点击「翻译」后，即使只查一个词，也会向配置的模型服务发送选中文字和所在组的原文。划词与网页翻译共享同一份原文快照，恢复原文后仍可复用。跨组划词使用选区起点所在组，正文外的选区使用第一组。没有识别到可翻译的正文时，只发送选中文字。

## 开发与验证

### 从源码构建

安装 Node.js 和 Bun。已有源码时，在仓库根目录直接执行最后两条命令。

```sh
git clone https://github.com/ghoulr/ooze.git
cd ooze
bun install --frozen-lockfile
bun run build
```

默认构建 [Chromium](#chromium) 版，加载目录 `.output/chrome-mv3`。构建 [Firefox](#firefox) 版时，将最后一条命令换成 `bun run build:firefox`，临时加载 `.output/firefox-mv2/manifest.json`。更新源码后重新构建，在浏览器中重新加载扩展并刷新网页。

### 常用命令

两个开发命令都启用热更新，不会自动启动浏览器或创建独立的浏览器配置文件。保持开发服务运行，在日常使用的浏览器中手动加载对应的开发版。若已安装正式版，建议调试期间先将其停用，避免两个版本同时运行。

| 命令 | 用途 |
| --- | --- |
| `bun run dev` | 在 [Chromium](#chromium) 浏览器中加载 `.output/chrome-mv3-dev` 目录 |
| `bun run dev:firefox` | 在 [Firefox](#firefox) 中临时加载 `.output/firefox-mv2-dev/manifest.json` |
| `bun check` | 依次运行 Oxlint、Svelte 和 TypeScript 检查、测试 |
| `bun test` | 运行 `tests/` 下的接口和构建测试，可加 `--watch` 监听变更 |
| `bun run zip` | 在 `.output` 下生成 Chromium ZIP |
| `bun run zip:firefox` | 在 `.output` 下生成 Firefox ZIP |

## 自动发版

向 GitHub 推送新的版本标签（如 `v0.1.2` 或 `0.1.2`）会触发 GitHub Actions。工作流使用标签里的版本号运行 `bun check`，分别打包 Chromium 和 Firefox，并用 `web-ext lint` 校验 Firefox 版。全部通过后，两个 ZIP 会附到同一个 GitHub Release。仓库里的版本号保持不变。

## 许可证

[MIT](LICENSE) © 2026 Zhou Rui
