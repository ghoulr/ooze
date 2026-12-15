# Ooze

Ooze 是一款面向桌面浏览器的双语阅读扩展，调用 OpenAI 兼容接口翻译网页。模型自动识别原文语言，译文默认跟随浏览器界面语言。

- **网页翻译**　点击工具栏的 Ooze 图标，译文逐段出现在原文下方。再次点击可停止后续请求并恢复原文。
- **划词翻译**　用鼠标选中文字，点击选区旁的「翻译」。点击浮窗外部或按 Esc 关闭。

网页和划词译文都保留原文中的标题、粗体、上下标和 HTTP / HTTPS 链接。

## 安装

从 [GitHub Releases](https://github.com/ghoulr/ooze/releases) 的 **Assets** 中下载对应平台的 ZIP，解压到固定的专用文件夹（`Source code` 压缩包仅包含源码）。

| 浏览器 | 下载文件 | 安装方式 |
| --- | --- | --- |
| Chrome、Edge、Brave、Ardia 等支持加载本地扩展的 Chromium 浏览器 | `Ooze-<版本号>-Chromium.zip` | [加载已解压的扩展](#chromium) |
| Firefox 桌面版 | `Ooze-<版本号>-Firefox.zip` | [临时加载](#firefox)，重启浏览器后需重新加载 |
| Safari | — | 暂不支持 |

### Chromium

1. 打开扩展管理页（Chrome 为 `chrome://extensions/`，Edge 为 `edge://extensions/`，其他浏览器从设置中打开「扩展程序」）。
2. 开启「开发者模式」，点击「加载已解压的扩展程序」（Load unpacked），选择直接包含 `manifest.json` 的文件夹。
3. 确认 Ooze 已启用并将图标固定到工具栏。安装后请勿移动或删除该文件夹。

### Firefox

Firefox 包未经 Mozilla 签名，仅支持临时加载：

1. 打开 `about:debugging#/runtime/this-firefox`，点击「临时载入附加组件」（Load Temporary Add-on）。
2. 选择解压目录中的 `manifest.json`。
3. 重启 Firefox 后如需继续使用，重新执行以上步骤。

### 命令行下载与更新

在 macOS 或 Linux 上，安装并登录 [GitHub CLI](https://cli.github.com/) 后可直接下载解压最新包。下载 Firefox 包时将 `pattern` 改为 `'Ooze-*-Firefox.zip'` 并使用独立目录；更新时将 `dir` 设为原安装目录的绝对路径：

```sh
(
  set -e
  dir="$HOME/Ooze"
  pattern='Ooze-*-Chromium.zip'
  tmp=$(mktemp -d)
  gh release download --repo ghoulr/ooze \
    --pattern "$pattern" --output "$tmp/Ooze.zip"
  unzip -tq "$tmp/Ooze.zip"
  unzip -oq "$tmp/Ooze.zip" -d "$dir"
  test -f "$dir/manifest.json"
  printf 'Extension directory: %s\n' "$dir"
)
```

### 更新

1. 用新版 ZIP 解压覆盖原目录中的文件，保持 `manifest.json` 位置不变。**不要先卸载扩展**，以免丢失设置。
2. Chromium 在扩展管理页点击 Ooze 的「重新加载」；Firefox 在 `about:debugging#/runtime/this-firefox` 中点击「重新载入」（若已移除则重新加载）。
3. 刷新已打开的网页即可使用新版。

## 配置

首次点击 Ooze 图标会自动打开设置页；之后可右键点击扩展图标，选择「选项」重新打开。

设置页右上角可切换界面语言（简体中文 / 英文）和外观（跟随系统 / 浅色 / 深色），切换后立即生效并保存。界面语言不影响译文的目标语言，外观仅作用于设置页、划词浮窗和翻译提示，不改变网页配色。

| 配置 | 说明 |
| --- | --- |
| 目标语言 | 默认「自动」，跟随浏览器界面语言，暂不支持时使用简体中文。也可指定简体中文、繁体中文、英语、日语、韩语、法语、德语或西班牙语 |
| API Base | 例如 `https://api.openai.com/v1` 或 `http://localhost:11434/v1`，也可填写完整的 `/chat/completions` 地址 |
| API Key | 使用 Bearer 认证，本地接口无需认证时可留空 |
| 模型名称 | 点击「同步模型」从列表选择支持文本对话的模型，也可手动输入模型 ID |
| 思考强度 | 日常翻译建议关闭思考；模型不支持所选档位时改选「接口默认」 |

- 网页和划词翻译共用同一套配置。修改目标语言并保存后，下次翻译生效。
- 已有配置时，打开设置页会自动请求 `GET /models`（不会替换当前已选模型）。
- 百炼 DeepSeek V4 默认关闭思考，其他配置默认沿用「接口默认」。百炼接口通过 `enable_thinking` 控制开关，其他 OpenAI 兼容接口在关闭思考时发送 `reasoning_effort: "none"`。
- 配置仅保存在当前浏览器的扩展本地存储中，密钥未加密。浏览器内部页面和禁止扩展运行的页面不支持翻译。

## 翻译行为与上下文

- **正文识别**：点击工具栏图标或划词「翻译」时，Ooze 在网页副本上通过 Mozilla Readability 识别正文，过滤导航、侧栏、纯链接列表和参考文献，并补充正文引用的可见脚注（每条脚注只翻译一次）。未识别到的区域仍可划词翻译。
- **上下文分组**：正文原文按段落分为不超过约 16,000 字符的上下文组，每次请求将同组原文作为上下文前缀发送，缓存命中与计费取决于模型服务。
- **并发与批量**：整篇前 3 个待译段落各自并发发出请求；第 4 段起同组内相邻短段合并请求（每批最多 8 段、约 1,200 字符，超长单段独立翻译），同时最多 3 个请求。返回格式异常时自动补译受影响的段落，接口报错时停止队列并保留已显示的译文。
- **本地缓存**：网页正文译文按「页面 URL（不含 `#` 锚点）+ 目标语言」保存在扩展独立的本地缓存中（最多保留最近 100 页、7 天过期）。再次翻译同一页面时直接复用已缓存段落并仅补译新增内容；命中缓存时可通过提示条中的「重新翻译」清除本页缓存并重译，也可在设置页一键清空全部缓存。
- **划词翻译**：仅选中文字不会发请求。点击「翻译」后会发送选中文字及所在组的原文（正文外使用第一组，无正文时仅发送选中文字），并与网页翻译共享同一份原文快照。
