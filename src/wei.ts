import { game, get, lib } from "noname";
import * as xai from "./ai";
import { playVoice } from "./audio";

async function distribute(player) {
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
		.set("processAI", list => lib.skill.xxtp_rules.xxtpAI.xunxunMove(list, get.event().player))
		.forResult();
	// 选择被中断且未返回分配结果时，仍使用合法的全部置底结果。
	const moved = result.moved;
	const valid = moved?.length === 2 && moved.every(list => Array.isArray(list)) && moved[1].length <= 2 && moved.flat().length === cards.length && new Set(moved.flat()).size === cards.length && moved.flat().every(card => cards.includes(card));
	const [bottom, gain] = valid ? moved : [cards, []];
	await game.cardsGotoPile(bottom);
	if (gain.length) {
		const gaining = player.gain({ cards: gain, animate: "draw" });
		await gaining;
		return player.getHistory("gain").includes(gaining) ? gaining.getg(player).length : 0;
	}
	return 0;
}

export const weiSkills: Record<string, any> = {
	xxtp_xunxun: {
		trigger: { player: "phaseDrawBegin1" },
		filter: event => !event.numFixed,
		check: event => event.num <= 2,
		async content(event, trigger, player) {
			trigger.changeToZero();
			playVoice(player, "lidian", "xunxun_common", event);
			if (!(await distribute(player))) {
				player.addTempSkill("xxtp_xunxun_end");
			}
		},
	},
	xxtp_xunxun_end: {
		trigger: { player: "phaseJieshuBegin" },
		charlotte: true,
		check: () => true,
		async content(event, trigger, player) {
			player.removeSkill("xxtp_xunxun_end");
			playVoice(player, "lidian", "xunxun_common", event);
			await distribute(player);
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
				const result = await player
					.chooseControl({ controls: ["摸牌交牌", "对方获底牌", "cancel2"], prompt: `忘隙（${i + 1}/${trigger.num}）：选择一项`, ai: () => get.event().xxtp_choice })
					.set("xxtp_choice", xai.wangxiChoice(player, target))
					.forResult();
				if (!["摸牌交牌", "对方获底牌"].includes(result.control)) {
					continue;
				}
				player.logSkill("xxtp_wangxi", target);
				playVoice(player, "lidian", [result.index === 0 ? "wangxi_share" : "wangxi_bottom", "wangxi_common"], result);
				if (result.index === 0) {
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
								const ai = lib.skill.xxtp_rules.xxtpAI;
								return ai.relation(evt.player, evt.target) > 0 ? 8 - ai.cardCost(card, evt.player) * 0.6 : 12 - ai.cardCost(card, evt.player) * 2;
							},
						});
					}
				} else {
					await target.gain({ cards: get.bottomCards(2), animate: "draw" });
				}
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
					player.logSkill("xxtp_ganglie");
					playVoice(player, "xiahoudun", "ganglie_draw", event);
					await player.draw(2);
					continue;
				}
				const controls = ["造成伤害"];
				if (source.countDiscardableCards(player, "he")) {
					controls.push("弃置牌");
				}
				controls.push("cancel2");
				const result = await player
					.chooseControl({ controls, prompt: `刚烈（${i + 1}/${trigger.num}）`, ai: () => get.event().xxtp_choice })
					.set("xxtp_choice", xai.ganglieChoice(player, source, controls))
					.forResult();
				if (!controls.includes(result.control) || result.control === "cancel2") {
					continue;
				}
				player.logSkill("xxtp_ganglie", source);
				playVoice(player, "xiahoudun", result.control === "造成伤害" ? "ganglie_damage" : "ganglie_discard", result);
				if (result.control === "造成伤害") {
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
				player.logSkill("xxtp_qingjian", result.targets);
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
			player.logSkill("xxtp_luoyi", target);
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
