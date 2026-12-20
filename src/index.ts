import { game, lib } from "noname";
import info from "../info.json";
import { createCharacterPack, portraitFiles, registerCharacterReplacements } from "./characters";
import { createSkillPack, dynamicTranslate } from "./skills";
import portraitStyles from "./portraits.css?inline";
import { registerLuanwu } from "./runtime";
import { audioFiles, installVoicePlayback } from "./audio";

export const type = "extension";

export default function (): importExtensionConfig {
	return {
		name: info.name,
		key: "xxtp",
		editable: false,
		connect: false,
		content() {
			installVoicePlayback();
			Object.assign(lib.dynamicTranslate, dynamicTranslate);
			// 录像先恢复定义和显示文本，后续 storage/markSkill 帧只恢复状态，不重新授权。
			Object.assign(game.videoContent, { xxtp_luanwu_register: (player: Player, id: string) => registerLuanwu(id) });
			lib.namePrefix.set("下", { color: "#7dd3fc", nature: "watermm" });
			if (!document.getElementById("xxtp-portraits")) {
				lib.init.sheet(portraitStyles).id = "xxtp-portraits";
			}
		},
		arenaReady() {
			registerCharacterReplacements();
			// content 执行时 package.skill 尚未装载，须等技能注册后再安装全局规则。
			for (const skill of ["xxtp_rules", "xxtp_qianxi_recycle", "xxtp_duliang_reduce", "xxtp_voice_cards"]) {
				game.addGlobalSkill(skill);
			}
		},
		config: {
			cover: {
				name: `<img src="${lib.assetURL}extension/${info.name}/image/xxtp/cover/cover.png" alt="下限突破" style="width:100%;border-radius:8px">`,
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
