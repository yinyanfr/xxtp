# 下限突破

无名杀十二武将扩展：魏、蜀、吴、群各三名，完整立绘、重设计技能、启发式 AI 与 91 条配音。以经典八人军争身份局为设计环境，支持离线游玩；联机功能处于测试期。

**[武将图鉴与语音试听](https://yinyanfr.github.io/xxtp/)** · **[下载安装包](https://github.com/yinyanfr/xxtp/releases/latest)** · [更新日志](CHANGELOG.md)

## 安装 0.4.0

1. 在 Releases 下载附件 **`xxtp-0.4.0.zip`**，不要下载 GitHub 自动生成的 Source code。附件使用 ASCII 文件名，避免 GitHub 过滤中文文件名。
2. 在无名杀的扩展菜单选择导入扩展，导入 ZIP，启用「下限突破」后重启；确认对应武将包已开启。不同客户端的入口名称可能不同。
3. 需要支持本仓库所用公开扩展 API 的无名杀版本；暂未给出覆盖所有分支的最低版本保证。0.4.0 起开放联机测试入口（见下方联机说明）；完整对局、其他扩展组合及跨客户端完整录像仍待进一步验收。

ZIP 根目录包含 `extension.js`、`info.json`、音频、图片与许可文件，可供游戏导入；不是包含源码目录的开发快照。

## 联机（测试期）

联机功能目前处于测试期：0.4.0 已开启扩展联机入口（`connect: true`）。当前仅支持安装相同版本无名杀本体与本扩展的经典八人军争身份局：

- 房主、客机与旁观端需启用相同版本的扩展；规则结算以房主所在的主控端为准。
- 支持普通客机断线重连与公开状态恢复；不承诺恢复拖拽中的每个界面动作。
- 不支持主控端迁移、跨版本混用、其他联机模式或任意扩展组合。
- 已通过自动输入驱动的定向回归与真实断线重连测试，但真人点击／拖拽、移动端、完整八人局及完整录像回放仍待验收；测试期支持范围与实现可能调整。

实现边界与验证记录见[联机兼容审计](docs/online-readiness.md)。

## 武将一览

| 势力 | 武将 |
| --- | --- |
| 魏 | 李典 · 夏侯惇 · 许褚 |
| 蜀 | 关羽 · 张飞 · 马岱 |
| 吴 | 孙坚 · 小乔 · 陈武＆董袭 |
| 群 | 华雄 · 袁术 · 李傕＆郭汜 |

图鉴包含卡面技能、完整立绘、获得／引用的技能、可展开的规则与 FAQ，以及带字幕的手动语音试听。当前开发依据为[卡面版 v3](assets/下限突破-卡面版-v3.md)与[规则集版 v3](assets/下限突破-规则集版-v3.md)，已合并三份试玩补丁及第二轮试玩平衡补丁；历史原稿与维护说明见[资料索引](assets/README.md)。网站会列出全部配音，游戏中的备用音频不一定自动触发。

## 本地开发

Node.js >= 22.12，pnpm 10。仓库作为无名杀 monorepo 的 Git submodule，位于 `packages/extension/xxtp/`，不是独立游戏客户端。

在本体仓库根目录：

```bash
git submodule update --init --recursive
corepack pnpm@10 install
```

进入扩展目录：

```bash
git switch main
corepack pnpm@10 lint
corepack pnpm@10 build
corepack pnpm@10 site:build
corepack pnpm@10 -C ../../.. dev
```

- 扩展构建写入本体的 `apps/core/extension/下限突破/`，运行时由本体提供 `noname`。
- 图鉴输出为 `dist/site/`，可用任意静态 HTTP 服务预览，例如 `python3 -m http.server 8080 --directory dist/site`；不要通过 `file://` 打开。
- `pnpm lint` 显式使用本仓库 ESLint，仅检查 `src/`、`site/`、`scripts/` 及配置，不继承本体配置、不启用项目类型分析。Lint 通过不等于 TypeScript 类型检查通过。
- 扩展修改先在本仓库提交推送，再由本体维护者另行提交 submodule 指针。本体不直接跟踪扩展内部文件；迁移前历史保留于本体。

## 网站维护

- `site/`：页面、样式、交互，以及合并补丁后的结算细则／FAQ（`content.json`）。
- `scripts/build-site.mjs`：用 TypeScript AST 读取 `src/characters.ts` 的武将信息、`src/skills.ts` 的卡面描述与 `src/audio.ts` 的语音字幕，不加载引擎；直接从当前规则集 v3 提取完整章节，不再在构建时拼接历史补丁。缺少卡面、规则章节、细则、立绘或音频会使构建失败。
- 立绘与封面沿用 `assets/下限突破-美术素材-v2/`；正式音频位于 `audio/`，由 `assets/下限突破-完整配音/audio/` 原始交付统一增益 +1.0 dB（对齐本体技能与阵亡语音加权平均约 -17.58 LUFS）后以 MP3 VBR q0 编码，原始交付不变。网站和扩展构建均使用 `audio/`。不生成新素材；更新技能机制时，也应同步核对网站细则和 FAQ。

## 自动发布

`.github/workflows/publish.yml` 监听 `main` 推送：

1. 比较推送前后 `package.json` 的版本。版本变化时，要求与 `info.json` 一致，并在 `CHANGELOG.md` 存在 `## 版本 — 日期` 条目。
2. 安装锁定的构建依赖，执行独立 Lint，构建并校验 ZIP。以 `v版本` 创建 Release，正文取自对应 Changelog 小节，在正文中保留音频来源致谢；已存在的 Release 不覆盖。
3. 仅网站、展示数据、媒体、许可或相关构建配置发生变化时部署 Pages；仅修改技能结算代码且未改变展示数据，不重新部署网站。

首次需在仓库 **Settings → Pages → Build and deployment → Source** 选择 **GitHub Actions**。工作流使用 `contents: write` 创建 Release，Pages 部署使用 `pages: write` 与 `id-token: write`，无需额外长期 Token。可手动运行工作流重试当前版本与网站部署。

CI 仅在临时 checkout 通过 `scripts/prepare-ci.mjs` 移除 `noname` workspace 链接和本体 tsconfig 继承，保留其余锁定依赖，再独立转译扩展（`noname` 仍为 external）。不安装、不构建、不类型检查本体，也不会把本体打进安装包。本地开发配置不受影响。

发布新版本时同步修改 `package.json`、`info.json` 和 `CHANGELOG.md`，推送到 `main` 即可。父仓库 submodule 指针更新与推送不由此工作流代办。

## 许可与已知边界

- 代码：[GPL-3.0-only](LICENSE)。图片、音频及原始交付资料遵循各自许可，代码许可不代表已取得所有素材的再授权。
- [音频许可说明](assets/下限突破-完整配音/LICENSE-NOTICE.md)：配音由 **elevenlabs.io** 生成，感谢其提供语音生成服务。生成时为 **Free 计划**，不含商用许可；适用条款及用途仍需核对。来源致谢保留在正文、网站页脚及随包说明中，不加入项目或发布标题。具体音色来源资料仍有待补充。
- 91 条音频已完成资源、解码和定向播放验证，不代表新增音频全部逐句人工听审或跨客户端完整回放验收。
- 联机功能处于测试期（`connect: true`）；不承诺跨版本、主控端迁移、其他模式或任意扩展组合，不追溯修复旧录像。AI 为公开信息下的保守启发式，不是完整救援搜索或胜率保证。
- 联机实现边界、已通过路径与剩余验收项见[联机兼容审计](docs/online-readiness.md)。
- [完整工程、规则、AI 与验证记录](docs/xxtp-extension.md) · 原始规则、美术、配音与试玩录像保留于 `assets/`。
