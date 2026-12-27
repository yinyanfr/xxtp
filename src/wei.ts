import { game, get, lib } from "noname";
import * as xai from "./ai";
import { playVoice } from "./audio";
import { consumeXunxun, qualifyXunxun, xunxunWindowOpen } from "./lidian-state";
import { beginLidianBottom } from "./lidian-memory";
import { chooseSkillOption } from "./choice";

async function distribute(player, end = false) {
	const cards = get.cards(4, true);
	await game.cardsGotoOrdering(cards);
	const result = await player
		.chooseToMove({
			prompt: "恂恂：获得至多两张牌，其余按从左到右的顺序置于牌堆底",
			forced: true,
			list: [["牌堆底", cards], ["获得"]],
		})
		.set("filterMove", (from, to, moved) => typeof to !== "number" || to !== 1 || moved[1].length < 2)
		.set("filterOk", moved => moved[1].length <= 2)
		.set("xxtp_xunxun_end", end)
		.set("processAI", list => lib.skill.xxtp_rules.xxtpAI.xunxunMove(list, get.event().player))
		.forResult();
	// 选择被中断且未返回分配结果时，仍使用合法的全部置底结果。
	const moved = result.moved;
	const valid = moved?.length === 2 && moved.every(list => Array.isArray(list)) && moved[1].length <= 2 && moved.flat().length === cards.length && new Set(moved.flat()).size === cards.length && moved.flat().every(card => cards.includes(card));
	const [bottom, gain] = valid ? moved : [cards, []];
	const finishMemory = beginLidianBottom(player, bottom);
	try {
		await game.cardsGotoPile(bottom);
	} finally {
		finishMemory();
	}
	if (gain.length) {
		const gaining = player.gain({ cards: gain, animate: "draw" });
		await gaining;
		return player.getHistory("gain").includes(gaining) ? gaining.getg(player).length : 0;
	}
	return 0;
}

/** 伤害入口和恂恂主动入口共用牌移动，不依赖或伪造伤害事件。 */
async function executeWangxi(player, target, control) {
	if (!player.isIn() || !target?.isIn() || target === player) {
		return;
	}
	if (control === "摸牌交牌") {
		await player.draw(2);
		if (player.isIn() && target.isIn() && player.countCards("he")) {
			await player.chooseToGive({
				target,
				position: "he",
				selectCard: 1,
				forced: true,
				prompt: "忘隙：交给对方一张牌",
				ai(card) {
					const evt = get.event();
					return lib.skill.xxtp_rules.xxtpAI.wangxiGiveScore(card, evt.player, evt.target);
				},
			});
		}
	} else if (control === "对方获底牌") {
		await target.gain({ cards: get.bottomCards(2), animate: "draw" });
	}
}

export const weiSkills: Record<string, any> = {
	xxtp_xunxun: {
		trigger: { player: "phaseDrawBegin1" },
		filter: event => !event.numFixed,
		check: (event, player) => xai.xunxunCheck(event, player),
		async content(event, trigger, player) {
			trigger.changeToZero();
			playVoice(player, "lidian", "xunxun_common", event);
			if (!(await distribute(player))) {
				qualifyXunxun(trigger, player);
			}
		},
	},
	xxtp_xunxun_end: {
		// 永久全局观察首次结束阶段；失去/重获恂恂不能绕过本回合已消费的窗口。
		trigger: { global: "phaseJieshuBegin" },
		charlotte: true,
		direct: true,
		firstDo: true,
		priority: 100,
		filter: (event, player) => event.player === player && xunxunWindowOpen(event, player),
		async content(event, trigger, player) {
			if (!consumeXunxun(trigger, player) || !player.isIn() || !player.hasSkill("xxtp_xunxun")) {
				return;
			}
			const options = [{ value: "重新选牌", label: "重新观看四张牌并分配" }];
			if (game.hasPlayer(target => target !== player)) {
				options.push({ value: "主动忘隙", label: "选择一名其他角色，主动执行一次〖忘隙〗" });
			}
			const control = await chooseSkillOption(player, options, "恂恂：重新选牌、主动执行一次忘隙，或取消", lib.skill.xxtp_rules.xxtpAI.xunxunEndPlan(player).control, true);
			if (!player.isIn() || !player.hasSkill("xxtp_xunxun")) {
				return;
			}
			if (control === "重新选牌") {
				player.logSkill("xxtp_xunxun", undefined, undefined, undefined, { xxtpVoice: false });
				game.log(player, "执行了", "#g恂恂·重新选牌");
				playVoice(player, "lidian", "xunxun_common", event);
				await distribute(player, true);
			} else if (control === "主动忘隙") {
				const chosen = await player
					.chooseTarget({
						prompt: "恂恂·主动忘隙：选择一名其他角色",
						filterTarget: (card, owner, target) => target !== owner && target.isIn(),
						ai: target => lib.skill.xxtp_rules.xxtpAI.wangxiTargetValue(get.event().player, target),
					})
					.forResult();
				const target = chosen.targets?.[0];
				if (!chosen.bool || chosen.targets?.length !== 1 || !target?.isIn() || target === player || !player.isIn() || !player.hasSkill("xxtp_xunxun")) {
					return;
				}
				const choiceEvent = {};
				const choice = await chooseSkillOption(
					player,
					[
						{ value: "摸牌交牌", label: "摸两张牌，然后交给其一张牌" },
						{ value: "对方获底牌", label: "令其获得牌堆底的两张牌" },
					],
					`恂恂·主动忘隙（${get.translation(target)}）：选择效果（确认后不可更换目标）`,
					xai.wangxiChoice(player, target, true),
					true
				);
				if (!["摸牌交牌", "对方获底牌"].includes(choice || "") || !player.isIn() || !target.isIn() || !player.hasSkill("xxtp_xunxun")) {
					return;
				}
				player.logSkill("xxtp_xunxun", target, undefined, undefined, { xxtpVoice: false });
				game.log(player, "执行了", "#g恂恂·主动忘隙");
				playVoice(player, "lidian", [choice === "摸牌交牌" ? "wangxi_share" : "wangxi_bottom", "wangxi_common"], choiceEvent);
				await executeWangxi(player, target, choice);
			}
		},
	},
	xxtp_wangxi: {
		trigger: { player: "damageEnd", source: "damageSource" },
		direct: true,
		filter(event) {
			return event.num > 0 && event.source?.isIn() && event.player.isIn() && event.source !== event.player;
		},
		async content(event, trigger, player) {
			const target = trigger.player === player ? trigger.source : trigger.player;
			for (let i = 0; i < trigger.num && player.isIn() && target.isIn(); i++) {
				const choiceEvent = {};
				const choice = await chooseSkillOption(
					player,
					[
						{ value: "摸牌交牌", label: "摸两张牌，然后交给其一张牌" },
						{ value: "对方获底牌", label: "令其获得牌堆底的两张牌" },
					],
					`忘隙（${i + 1}/${trigger.num}，${get.translation(target)}）：选择一项`,
					xai.wangxiChoice(player, target),
					true
				);
				if (!["摸牌交牌", "对方获底牌"].includes(choice || "")) {
					continue;
				}
				player.logSkill("xxtp_wangxi", target, undefined, undefined, { xxtpVoice: false });
				playVoice(player, "lidian", [choice === "摸牌交牌" ? "wangxi_share" : "wangxi_bottom", "wangxi_common"], choiceEvent);
				await executeWangxi(player, target, choice);
			}
		},
	},
	xxtp_ganglie: {
		trigger: { player: "damageEnd" },
		direct: true,
		async content(event, trigger, player) {
			for (let i = 0; i < trigger.num && player.isIn(); i++) {
				const source = trigger.source;
				if (!source?.isIn()) {
					player.logSkill("xxtp_ganglie", undefined, undefined, undefined, { xxtpVoice: false });
					playVoice(player, "xiahoudun", "ganglie_draw", event);
					await player.draw(2);
					continue;
				}
				const controls = ["造成伤害"];
				if (source.countDiscardableCards(player, "he")) {
					controls.push("弃置牌");
				}
				controls.push("cancel2");
				const choiceEvent = {};
				const choice = await chooseSkillOption(
					player,
					controls.filter(control => control !== "cancel2").map(control => ({ value: control, label: control === "造成伤害" ? "对其造成1点伤害" : "弃置其一张牌" })),
					`刚烈（${i + 1}/${trigger.num}，${get.translation(source)}）：选择一项`,
					xai.ganglieChoice(player, source, controls),
					true
				);
				if (!["造成伤害", "弃置牌"].includes(choice || "")) {
					continue;
				}
				player.logSkill("xxtp_ganglie", source, undefined, undefined, { xxtpVoice: false });
				playVoice(player, "xiahoudun", choice === "造成伤害" ? "ganglie_damage" : "ganglie_discard", choiceEvent);
				if (choice === "造成伤害") {
					await source.damage({ source: player, num: 1, nocard: true });
				} else {
					await player.discardPlayerCard({ target: source, position: "he", forced: true });
				}
			}
		},
	},
	xxtp_qingjian: {
		trigger: { player: "gainAfter", global: "loseAsyncAfter" },
		direct: true,
		filter(event, player) {
			return event.getg?.(player)?.length > 0 && event.getParent("phaseDraw").player !== player && player.countCards("h") > 0 && game.hasPlayer(target => target !== player);
		},
		async content(event, trigger, player) {
			const result = await player
				.chooseCardTarget({
					prompt: "清俭：将任意数量手牌交给一名其他角色",
					position: "h",
					selectCard: [1, Infinity],
					filterCard: true,
					filterTarget: lib.filter.notMe,
					ai1(card) {
						const owner = get.event().player;
						const ai = lib.skill.xxtp_rules.xxtpAI;
						return game.hasPlayer(target => target !== owner && ai.relation(owner, target) > 0.3) ? ai.giveCardScore(card, owner) : -1;
					},
					ai2: target => lib.skill.xxtp_rules.xxtpAI.drawValue(get.event().player, target) - 0.4,
				})
				.forResult();
			if (result.bool) {
				if (result.targets?.length !== 1 || result.targets[0] === player || !result.targets[0].isIn() || !result.cards?.length || new Set(result.cards).size !== result.cards.length || !result.cards.every(card => player.getCards("h").includes(card))) {
					return;
				}
				player.logSkill("xxtp_qingjian", result.targets, undefined, undefined, { xxtpVoice: false });
				playVoice(player, "xiahoudun", "qingjian_give", event);
				await result.targets[0].gain({ cards: result.cards, source: player, animate: "giveAuto" });
			}
		},
		group: "xxtp_qingjian_guard",
	},
	xxtp_qingjian_guard: {
		trigger: { global: "damageBegin4" },
		check: (event, player) => xai.guardCheck(event, player),
		filter(event, player) {
			return event.player !== player && event.num > 1 && !event.xxtp_guards?.includes(player);
		},
		async content(event, trigger, player) {
			playVoice(player, "xiahoudun", "qingjian_protect", event);
			// 修改同一个伤害事件，不重建伤害；每名承伤者在该事件中只接替一次，防止多夏侯惇循环。
			(trigger.xxtp_guards ??= []).push(player);
			trigger.player = player;
		},
	},
	xxtp_luoyi: {
		trigger: { player: "useCardToPlayered" },
		direct: true,
		filter(event, player) {
			return ["sha", "juedou"].includes(event.card.name) && (player.countDiscardableCards(player, "he") || event.target.countDiscardableCards(player, "he"));
		},
		async content(event, trigger, player) {
			const target = trigger.target;
			const result = await player
				.chooseTarget({
					prompt: "裸衣：选择弃置你或此目标的一张牌",
					filterTarget: (card, owner, current) => (current === owner || current === get.event().xxtp_target) && current.countDiscardableCards(owner, "he") > 0,
					ai: current => lib.skill.xxtp_rules.xxtpAI.luoyiVictim(get.event().player, get.event().xxtp_target, current),
				})
				.set("xxtp_target", target)
				.forResult();
			if (!result.bool || result.targets?.length !== 1) {
				return;
			}
			player.logSkill("xxtp_luoyi", target, undefined, undefined, { xxtpVoice: false });
			const victim = result.targets[0];
			if ((victim !== player && victim !== target) || !victim.isIn() || !victim.countDiscardableCards(player, "he")) {
				return;
			}
			// 只记录弃置前公开的武器，弃出暗手牌后才揭示的牌不用于“夺兵刃”语音。
			const weapons = victim.getCards("e").filter(card => get.subtype(card) === "equip1");
			const discard = await player
				.discardPlayerCard({
					target: victim,
					position: "he",
					forced: true,
					ai(button) {
						const evt = get.event();
						return lib.skill.xxtp_rules.xxtpAI.luoyiScore(evt.player, evt.xxtp_target, evt.target, get.position(button.link) === "h" && evt.target !== evt.player ? undefined : button.link);
					},
				})
				.set("xxtp_target", target)
				.forResult();
			if (!discard.bool || !discard.cards?.length) {
				return;
			}
			const hand = player.countCards("h") < target.countCards("h");
			const equip = player.countCards("e") < target.countCards("e");
			const use = trigger.getParent();
			if (hand || equip) {
				const args = (use.customArgs[target.playerid] ??= {});
				args.extraDamage = (args.extraDamage || 0) + 1;
			}
			if (hand && equip) {
				(use.customArgs[target.playerid] ??= {}).directHit = true;
				// 无懈询问按目标过滤，不禁止其他目标结算时的响应。
				(use.xxtp_noWuxie ??= []).push(target);
			}
			if (hand && equip) {
				playVoice(player, "xuchu", "luoyi_unrespondable", event);
			} else if (victim === player) {
				playVoice(player, "xuchu", "luoyi_self", event);
			} else if (discard.cards.some(card => weapons.includes(card))) {
				playVoice(player, "xuchu", "luoyi_disarm", event);
			}
		},
	},
};
