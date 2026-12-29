import { _status, game, get, lib } from "noname";
import { voicePools } from "./audio";

/** 转化牌与连续出杀必须在真实用牌/打出事件中判定，不在 mod 或 AI 查询中发声。 */
export const voiceSkills: Record<string, any> = {
	xxtp_voice_cards: {
		voicePools,
		dispatched: new WeakMap<object, Set<string>>(),
		tianxiangSources: new WeakMap<object, Set<Player>>(),
		recordTianxiang(player: Player, phase: GameEvent): void {
			const sources = lib.skill.xxtp_voice_cards.tianxiangSources;
			const owners = sources.get(phase) ?? new Set<Player>();
			owners.add(player);
			sources.set(phase, owners);
		},
		/** 仅保存实际觉醒的公开事实，不以当前持技、体力或技能恢复推断。 */
		recordAwakening(player: Player, skill: string): boolean {
			const awakened = (player.storage.xxtp_voice_awakened ??= []);
			if (!awakened.includes(skill)) {
				awakened.push(skill);
				lib.skill.xxtp_rules.syncPublicStorage(player, "xxtp_voice_awakened");
				return true;
			}
			return false;
		},
		/** 仅供已确认的公开结算调用；同一事件/分支去重，随机结果一次选定后交给引擎广播及录像。 */
		playVoice(player: Player, character: string, branch: string | string[], event: object, id?: string): void {
			const self = lib.skill.xxtp_voice_cards;
			if (_status.video || game.online || (!player.isIn() && branch !== "die") || ![player.name, player.name1, player.name2].includes(`xxtp_${character}`)) {
				return;
			}
			const branches = Array.isArray(branch) ? branch : [branch];
			const key = `${player.playerid}:${character}:${branches.join("|")}`;
			const seen = self.dispatched.get(event) ?? new Set<string>();
			if (seen.has(key)) {
				return;
			}
			seen.add(key);
			self.dispatched.set(event, seen);
			const pool = branches.flatMap(branch => self.voicePools?.[character]?.[branch] ?? []).filter(entry => !id || entry.id === id);
			if (!pool.length) {
				return;
			}
			const path = pool[Math.floor(Math.random() * pool.length)].path;
			game.trySkillAudio("xxtp_voice", player, true, false, { audio: path });
		},
		/** 仅供语音归因：排除不计次数或已有其他公开出杀许可的事件，不改写任何 mod。 */
		yijuePermits(event: GameEvent, player: Player, prior: GameEvent[]): boolean {
			if (!player.hasSkill("xxtp_yijue") || event.addCount === false) {
				return false;
			}
			const skills = player.getModableSkills().filter(skill => skill !== "xxtp_yijue");
			const usable = get.info(event.card).usable;
			const base = typeof usable === "function" ? usable(event.card, player) : usable;
			const limit = game.checkMod(event.card, player, base, "cardUsable", skills);
			if (typeof limit !== "number" || prior.filter(used => used.addCount !== false).length < limit) {
				return false;
			}
			return !event.targets?.length || !event.targets.every(target => game.checkMod(event.card, player, target, false, "cardUsableTarget", skills));
		},
		trigger: { player: ["useCard", "respond", "dieBegin"] },
		forced: true,
		silent: true,
		popup: false,
		firstDo: true,
		forceDie: true,
		filter(event, player) {
			if (event.name === "die") {
				const main = player.name1 || player.name;
				return ["xxtp_guanyu", "xxtp_yuanshu"].includes(main) && !event.noDieAudio;
			}
			return ["sha", "jiu"].includes(event.card?.name);
		},
		async content(event, trigger, player) {
			const owner = trigger.player;
			const self = lib.skill.xxtp_voice_cards;
			if (trigger.name === "die") {
				trigger.noDieAudio = true;
				trigger.xxtp_voice_die = true;
				// die 触发晚于胜负判定；在死亡内容已确认死亡后的分段入口同步播放，不能再排入子事件队列。
				trigger.pushHandler("onDie", (death, { state }) => {
					if (state !== "begin" || !death.xxtp_voice_die || !death.player.isDead()) {
						return;
					}
					death.xxtp_voice_die = false;
					const owner = death.player;
					const character = (owner.name1 || owner.name).replace(/^xxtp_/, "");
					const skill = character === "guanyu" ? "xxtp_danxin" : "xxtp_chengdi";
					const awakened = owner.getStorage("xxtp_voice_awakened").includes(skill) || owner.awakenedSkills.includes(skill);
					lib.skill.xxtp_voice_cards.playVoice(owner, character, "die", death, `xxtp_${character}_die_${awakened ? "02" : "01"}`);
				});
				return;
			}
			const phase = trigger.getParent("phaseUse", true);
			const ownPhase = trigger.name === "useCard" && phase?.player === owner;
			const prior = ownPhase ? owner.getHistory("useCard", used => used !== trigger && used.card.name === "sha" && used.getParent("phaseUse", true) === phase) : [];
			const repeated = ownPhase && prior.length > 0;
			if (trigger.card.name === "sha") {
				const blackBefore = prior.filter(used => get.color(used.card) === "black").length;
				if (ownPhase && owner.hasSkill("xxtp_danxin") && !owner.awakenedSkills.includes("xxtp_danxin") && !owner.getStorage("xxtp_voice_awakened").includes("xxtp_danxin") && get.color(trigger.card) === "black" && blackBefore === 1) {
					self.playVoice(owner, "guanyu", "yijue_special", trigger);
				} else if (repeated && self.yijuePermits(trigger, owner, prior)) {
					self.playVoice(owner, "guanyu", "yijue_chain", trigger);
				} else if (ownPhase && !prior.length && trigger.skill === "xxtp_yijue" && ["red", "black"].includes(get.color(trigger.card, owner) || "")) {
					self.playVoice(owner, "guanyu", "yijue_convert", trigger, `xxtp_guanyu_yijue_convert_${get.color(trigger.card, owner) === "red" ? "01" : "02"}`);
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
