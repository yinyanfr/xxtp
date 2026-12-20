# 下限突破 · 美术素材 v2

为原创武将扩展设计的独立美术资源，不含官方原画、卡框、技能文字或扩展程序。相对 v1，改用更清爽的数字插画：明确线条、简洁色块、减弱陈旧纹理、控制背景细节。魏蓝、蜀红、吴绿、群灰紫。人物动作和道具围绕各自的称号及技能叙事设计。

## 武将立绘（12 张 RGB PNG，1024 × 1536）

| 势力 | 武将 | 称号 | 文件（portraits/） |
|---|---|---|---|
| 魏 | 李典 | 忘私谋远 | lidian.png |
| 魏 | 夏侯惇 | 独目擎军 | xiahou_dun.png |
| 魏 | 许褚 | 解甲鏖战 | xuchu.png |
| 蜀 | 关羽 | 过关斩将 | guanyu.png |
| 蜀 | 张飞 | 酒烈矛狂 | zhangfei.png |
| 蜀 | 马岱 | 藏锋伺隙 | madai.png |
| 吴 | 孙坚 | 身当一面 | sunjian.png |
| 吴 | 小乔 | 暗香蚀骨 | xiaoqiao.png |
| 吴 | 陈武＆董袭 | 死战连舟 | chenwu_dongxi.png |
| 群 | 华雄 | 一夫当关 | huaxiong.png |
| 群 | 袁术 | 淮南帝梦 | yuanshu.png |
| 群 | 李傕＆郭汜 | 双狼噬阙 | lijue_guosi.png |

## 封面

`cover/cover.png`（1536 × 1024，RGB PNG）：四势力构图，标题「下限突破」。

## 标记（8 张独立 RGBA PNG，1254 × 1254）

| 文件（markers/） | 用途 |
|---|---|
| marker_qianxi.png | 潜袭：隐藏实体牌的公开状态标识 |
| marker_liang.png | 粮：隐藏实体牌的公开数量标识 |
| status_danxin.png | 丹心：黑色杀使用次数提示 |
| status_red_lock.png | 潜袭：红色牌使用或打出限制 |
| status_black_lock.png | 潜袭：黑色牌使用或打出限制 |
| status_tianxiang.png | 天香：回合结束后待失去体力 |
| status_reset_limited.png | 凶算：回合结束后待恢复限定技 |
| status_grant_luanwu.png | 凶算：回合结束后待获得乱武 |

标记各自独立透明背景，可缩放用于头像旁或技能状态区域。黑杀计数、粮的数量、限定技的具体名称等动态信息由程序叠加显示；不要以图标代替隐藏实体牌或暴露其身份。已有的酒、连环等通用状态可以沿用游戏原有资源。本版未进行无名杀内的显示适配和实际运行测试。

`prompts.json` 保存各项素材使用的生成提示词及尺寸，便于后续继续修改统一风格。初版原始图像另行保留。
