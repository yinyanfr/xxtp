import { _status, game, lib } from "noname";
import { voicePools } from "./audio";

/** 转化牌与连续出杀必须在真实用牌/打出事件中判定，不在 mod 或 AI 查询中发声。 */
export const voiceSkills: Record<string, any> = {
	xxtp_voice_cards: {
		voicePools,
		dispatched: new WeakMap<object, Set<string>>(),
		/** 仅供已确认的公开结算调用；同一事件/分支去重，随机结果一次选定后交给引擎广播及录像。 */
		playVoice(player: Player, character: string, branch: string | string[], event: object): void {
			const self = lib.skill.xxtp_voice_cards;
			if (_status.video || !player.isIn() || ![player.name, player.name1, player.name2].includes(`xxtp_${character}`)) {
				return;
			}
			const branches = Array.isArray(branch) ? branch : [branch];
			const key = `${character}:${branches.join("|")}`;
			const seen = self.dispatched.get(event) ?? new Set<string>();
			if (seen.has(key)) {
				return;
			}
			seen.add(key);
			self.dispatched.set(event, seen);
			const pool = branches.flatMap(branch => self.voicePools?.[character]?.[branch] ?? []);
			if (!pool.length) {
				return;
			}
			const path = pool[Math.floor(Math.random() * pool.length)];
			game.trySkillAudio("xxtp_voice", player, true, false, { audio: path });
		},
		trigger: { player: ["useCard", "respond"] },
		forced: true,
		silent: true,
		popup: false,
		firstDo: true,
		filter: event => ["sha", "jiu"].includes(event.card?.name),
		async content(event, trigger, player) {
			const owner = trigger.player;
			const phase = trigger.getParent("phaseUse", true);
			const repeated = trigger.name === "useCard" && phase?.player === owner && owner.getHistory("useCard", used => used !== trigger && used.card.name === "sha" && used.getParent("phaseUse", true) === phase).length > 0;
			if (trigger.card.name === "sha") {
				if (owner.hasSkill("xxtp_yijue") && repeated) {
					lib.skill.xxtp_voice_cards.playVoice(owner, "guanyu", "yijue_chain", trigger);
				} else if (trigger.skill === "xxtp_yijue") {
					lib.skill.xxtp_voice_cards.playVoice(owner, "guanyu", "yijue_convert", trigger);
				} else if (trigger.skill === "xxtp_wusheng") {
					lib.skill.xxtp_voice_cards.playVoice(owner, "guanyu", "wusheng_common", trigger);
				}
				if (owner.hasSkill("xxtp_paoxiao") && repeated) {
					lib.skill.xxtp_voice_cards.playVoice(owner, "zhangfei", "paoxiao_chain", trigger);
				}
			} else if (trigger.skill === "xxtp_shijiu") {
				lib.skill.xxtp_voice_cards.playVoice(owner, "zhangfei", "shijiu_convert", trigger);
			} else if (trigger.getParent("xxtp_paoxiao_drink", true)) {
				lib.skill.xxtp_voice_cards.playVoice(owner, "zhangfei", "paoxiao_drink", trigger);
			}
		},
	},
};
