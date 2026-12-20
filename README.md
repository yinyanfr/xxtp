# 下限突破（xxtp）

无名杀十二武将扩展，工作区包名为 `@noname-extension/xxtp`。

## 开发

本仓库作为无名杀 monorepo 的 Git submodule，放置于 `packages/extension/xxtp/`。保留对本体 workspace、TypeScript 配置及构建工具的依赖，不是可独立运行的游戏客户端。

在本体仓库根目录执行：

```bash
git submodule update --init --recursive
corepack pnpm install
```

进入扩展目录后：

```bash
git switch main
corepack pnpm build
corepack pnpm lint
corepack pnpm -C ../../.. dev
```

构建产物写入本体的 `apps/core/extension/下限突破/`。扩展修改需在本仓库提交并推送，然后在本体仓库另行提交 submodule 指针；本体不会直接跟踪扩展内部文件。

迁移前的开发历史仍保留在本体仓库，本仓库以迁移时的完整扩展快照接续开发。

## 文档与许可

- [工程、规则、AI 与验证说明](docs/xxtp-extension.md)
- [更新日志](CHANGELOG.md)
- 代码沿用 [GPL-3.0](LICENSE)，素材授权以各自说明为准。
- [配音许可说明](assets/下限突破-完整配音/LICENSE-NOTICE.md)：ElevenLabs Free 素材不含商用许可，公开非商业分享需按说明在发布标题中署名 `elevenlabs.io` 或 `11.ai`。
