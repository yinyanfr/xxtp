import { lib } from "noname";

/** 天香第二项永久失去时，实际提示与合法性保持一致。 */
export const dynamicTranslate = {
	xxtp_tianxiang(player: Player): string {
		if (player.storage.xxtp_piaoling_choice === "give") {
			return "当你受到伤害时，你可以弃置一张红桃牌，防止此伤害。<br>〖飘零〗：已永久失去第二项效果。";
		}
		return lib.translate.xxtp_tianxiang_info;
	},
};
