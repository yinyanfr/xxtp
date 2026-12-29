# 咆哮：仅被闪成功抵消才触发饮酒

## 规则依据与范围

用户在新版配音接入后明确确认：只有【杀】被【闪】抵消才触发喝酒，并追加授权修复。此项是配音任务之后的独立规则fix；不改变已批准音频、杀/酒使用次数、酒效下手牌转换、多目标去重、喝酒处理时机或AI。

原卡面“你使用的【杀】被抵消后”保持原文，网站结算细则明确其含义为“被闪成功抵消”；转化闪及视为使用的闪均属于合法闪，不要求消耗实体闪。

## 根因与修复

旧实现同时监听 `shaMiss` 和通用 `eventNeutralized`，只检查牌名为杀，就给整次 `useCard` 写入 `xxtp_missed`。前者是标准闪流程中的中间节点，后者不是闪专有事件；因此既可能把无闪的通用抵消计入，也可能在贯石斧撤销闪的抵消后留下过期标记。

本地宿主标准杀流程（只读 `apps/core/card/standard.js`）会：

1. 通过 `chooseToUse` 得到闪响应，要求 `bool: true` 和 `result: "shaned"`；每次有效闪减少 `shanRequired`。
2. 闪数满足后触发 `shaMiss`；此时贯石斧等仍可修改响应结果并恢复命中。
3. 确认未命中后写入 `event.result = { bool: false }`，再触发 `shaUnhirt`（此拼写为宿主现有事件名）；恢复命中则走伤害分支并写入 `{ bool: true }`。

因此改在 `shaUnhirt` 同时确认：

- 牌为杀，最终结果 `result.bool === false`；
- `shanRequired === 0`，不是只出了一部分闪；
- `responded.bool === true`、`responded.result === "shaned"`，且响应牌名确为闪。

只有全部满足才沿用旧的 `xxtp_missed` 标记。直接跳过闪询问但没有真实闪响应、仅无效化/取消/防止伤害，以及闪被无效、数量不足、贯石斧恢复命中，都不登记。无实体牌的转化/视为使用闪仍按正常响应对象接受。

`xxtp_paoxiao_drink` 继续在 `useCardAfter` 检查标记及当前无酒效，一次使用最多视为使用一张酒；饮酒配音仍由该真实用酒事件触发，不另行发声或伪造事件。

## 最小回归路径

- 普通闪、转化闪、视为使用闪成功抵消：应登记，整次杀结束后无酒效则喝酒。
- 两闪要求只出一张、闪未成功生效：不登记。
- 没有闪，仅通用neutralize、取消或防伤：不登记。
- 闪成功后发动贯石斧恢复命中：不登记；即使后续伤害被防止，也不能重新当作闪抵消。
- 刺杀的额外弃牌要求成功/失败：分别验证最终抵消/命中；不能只看曾用过闪。
- 多目标一张杀中一名或多名目标被闪抵消：整次结算后最多喝一次。
- 回合外实际用杀同样适用；当前已有酒效维持原有不重复喝酒判断。

此修复与配音接入若后续提交，应保持独立fix提交，不自动发布或升级版本。

## 本地验证结果

- `pnpm lint`、`pnpm exec prettier -c src/shu.ts site/content.json`、`git diff --check` 通过。
- `pnpm build --outDir output/voice-integration`、`pnpm site:build` 通过；本地安装包 `output/xxtp-fish-drama3-local.zip` 已重建，版本仍为0.6.2，未发布或覆盖宿主安装。
- `node --experimental-vm-modules tmp/check-paoxiao-shan.mjs`：使用本地宿主真实标准杀 `content` 驱动18个定向场景，覆盖普通/转化/视为闪、两闪满足/不足、闪失效、防伤、贯石斧、刺杀、跳过闪、直接命中、通用neutralize、取消、多目标及已有酒效，全部通过。选择、伤害及调度边界使用模拟，不能冒充完整真实对局。
- `node --experimental-vm-modules tmp/check-voice-integration.mjs`：原35个语音定向场景及真实宿主音频解析器98条路径/字幕回归通过；音频文件未改动，无新增听感判断。
- 回合外用杀沿用相同内容与不限定回合的触发条件，但本轮未额外运行完整引擎中的回合外实战，也未进行真实联机/重连验收。
