# Ooze

基于 WXT、Svelte 和 TypeScript 的浏览器扩展。Ardia 和 Chrome 共用一份 Manifest V3 构建产物。

## 本地使用

```sh
bun install
bun run build
```

日常使用时，加载 `.output/chrome-mv3` 目录。修改代码后重新构建，再在浏览器中重新加载扩展。

- **Ardia** 打开 Settings → Extensions → Load Unpacked。
- **Chrome** 打开 `chrome://extensions`，开启开发者模式，选择「加载已解压的扩展程序」。

## 开发与验证

| 命令 | 用途 |
| --- | --- |
| `bun run dev:ardia` | 启动热更新，首次在 Ardia 手动加载 `.output/chrome-mv3-dev` |
| `bun run dev` | 启动 WXT 并自动打开 Chrome |
| `bun check` | 依次运行 Oxlint、Svelte 和 TypeScript 检查、测试 |
| `bun test` | 单独运行测试，可加 `--watch` 监听变更 |
| `bun run zip` | 在 `.output` 下生成发布压缩包 |

Firefox 和 Edge 保留单独的开发、构建和打包命令，在 `dev`、`build` 或 `zip` 后加 `:firefox` 或 `:edge` 即可。

开发版依赖运行中的 WXT 服务，热更新需要访问本机服务并使用 `tabs` 和 `scripting` 权限。生产版不包含这些开发权限。

单元测试使用 `bun:test`，在 `tests/` 下新增 `*.test.ts` 即可。现有冒烟测试会单独构建到 `.output/test`，检查生产版的弹窗入口和权限。
