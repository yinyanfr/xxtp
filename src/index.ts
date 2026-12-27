import { game, lib } from "noname";
import info from "../info.json";
import artwork from "../artwork.json";
import { createCharacterPack, portraitFiles, registerCharacterReplacements } from "./characters";
import { createSkillPack, dynamicTranslate } from "./skills";
import { portraitStyles } from "./portraits";
import { installChoicePresentation } from "./choices";
import choiceStyles from "./choices.css?inline";
import { registerLuanwu } from "./runtime";
import { audioFiles, installVoicePlayback } from "./audio";
import { installReconnect } from "./online";
import * as skillAI from "./ai";

export const type = "extension";

export default function (): importExtensionConfig {
	return {
		name: info.name,
		key: "xxtp",
		editable: false,
		// 联机功能处于测试期：仅支持相同版本本体与扩展的经典身份局。
		connect: true,
		content() {
			installReconnect();
			installVoicePlayback();
			installChoicePresentation();
			Object.assign(lib.dynamicTranslate, dynamicTranslate);
			// 录像先恢复定义和显示文本，后续 storage/markSkill 帧只恢复状态，不重新授权。
			Object.assign(game.videoContent, { xxtp_luanwu_register: (player: Player, id: string) => registerLuanwu(id) });
			lib.namePrefix.set("下", { color: "#7dd3fc", nature: "watermm" });
			if (!document.getElementById("xxtp-portraits")) {
				const style = document.createElement("style");
				style.id = "xxtp-portraits";
				style.textContent = `${portraitStyles(lib.assetURL)}\n${choiceStyles}`;
				document.head.append(style);
			}
		},
		arenaReady() {
			registerCharacterReplacements();
			lib.skill.xxtp_rules.xxtpAI = skillAI;
			// content 执行时 package.skill 尚未装载，须等技能注册后再安装全局规则。
			for (const skill of ["xxtp_rules", "xxtp_xunxun_end", "xxtp_qianxi_recycle", "xxtp_duliang_reduce", "xxtp_voice_cards", "xxtp_online_state"]) {
				game.addGlobalSkill(skill);
			}
		},
		config: {
			cover: {
				name: `<img src="${lib.assetURL}extension/${info.name}/image/xxtp/cover/${artwork.revision}/cover.png" alt="下限突破：重整旗鼓，各展其长" width="1536" height="1024" style="width:100%;height:auto;border-radius:8px">`,
				clear: true,
				nopointer: true,
			},
		},
		help: {},
		package: {
			...info,
			character: createCharacterPack(),
			card: {
				card: {},
				translate: {},
				list: [],
			},
			skill: createSkillPack(),
		},
		files: { character: [...portraitFiles], card: [], skill: [], audio: [...audioFiles] },
	};
}
