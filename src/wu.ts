import { game, get, lib, ui } from "noname";
import { phaseOf, recordTianxiang, registerTianxiangLoss, tianxiangGiving, tianxiangHistory, tianxiangRecipientId } from "./runtime";
import * as xai from "./ai";
import { playVoice } from "./audio";
import { capturePublicState, syncPublicStorage } from "./online";
import { chooseSkillOption } from "./choice";

/** 仅发给正在选择的玩家；不向旁观者或其他玩家提前泄露未确认的目标。 */
function yinghunPreview(player: Player, id: string, rows: { target: Player; text: string }[]): void {
	const render = function (key, items) {
		document.querySelectorAll("[data-xxtp-yinghun]").forEach(node => {
			if ((node as HTMLElement).dataset.xxtpYinghun === key) {
				node.remove();
			}
		});
		for (const { target, text } of items) {
			const node = ui.create.div(".xxtp-yinghun-preview", target, text);
			node.dataset.xxtpYinghun = key;
			node.style.cssText = "position:absolute;left:0;top:40%;width:100%;height:auto;z-index:10;background:rgba(0,0,0,.8);color:white;text-align:center;pointer-events:none;";
		}
	};
	if (player.isOnline() || (!rows.length && player.isOnline2())) {
		player.send(render, id, rows);
	} else if (player.isMine() || (!rows.length && player === game.me)) {
		render(id, rows);
	}
}

function discardedHearts(event, player) {
	if (event.name === "lose" && event.getlx === false) {
		return [];
	}
	// 同时弃置的 getl 聚合对象不保留花色快照，须查找对应的底层失牌事件。
	const losses = event.name === "loseAsync" ? player.getHistory("lose", loss => loss.getParent("loseAsync") === event) : [event.getl?.(player)];
	return [...new Set<Card>(losses.filter(loss => loss?.type === "discard").flatMap(loss => (loss.xxtp_hearts || []).filter(card => loss.cards2.includes(card) && get.position(card) === "d")))];
}

export const wuSkills: Record<string, any> = {
	xxtp_yinghun: {
		trigger: { player: "phaseZhunbeiBegin" },
		direct: true,
		filter: (event, player) => player.isDamaged(),
		async content(event, trigger, player) {
			const x = player.getDamagedHp();
			const plan = xai.yinghunPlan(player, x);
			while (player.isIn()) {
				const mode = await chooseSkillOption(
					player,
					[
						{ value: "摸X弃1", label: "令一名角色摸X张牌，然后令一名角色弃置1张牌" },
						{ value: "摸1弃X", label: "令一名角色摸1张牌，然后令一名角色弃置X张牌" },
					],
					`英魂：X=${x}，不同目标时X=${Math.max(0, x - 1)}`,
					plan.score > 0 ? (plan.mode === 0 ? "摸X弃1" : "摸1弃X") : "cancel2",
					true
				);
				if (!["摸X弃1", "摸1弃X"].includes(mode || "")) {
					return;
				}
				const first = await player
					.chooseTarget({ prompt: "英魂：选择摸牌角色", filterTarget: lib.filter.all, ai: target => (target === get.event().xxtp_target ? 1 : -1) })
					.set("xxtp_target", plan.draw)
					.forResult();
				if (!first.bool || first.targets?.length !== 1) {
					return;
				}
				const second = await player
					.chooseTarget({ prompt: "英魂：选择弃牌角色（可以再次选择同一角色）", filterTarget: lib.filter.all, ai: target => (target === get.event().xxtp_target ? 1 : -1) })
					.set("xxtp_target", plan.discard)
					.forResult();
				if (!second.bool || second.targets?.length !== 1) {
					return;
				}
				const drawTarget = first.targets[0];
				const discardTarget = second.targets[0];
				const count = Math.max(0, x - (drawTarget === discardTarget ? 0 : 1));
				const draw = mode === "摸X弃1" ? count : 1;
				const discard = mode === "摸X弃1" ? 1 : count;
				const previews: { target: Player; text: string }[] = [];
				// 两次独立选择允许同一角色占用两个位置；确认前显示各项数值，不合并净牌差。
				for (const target of new Set([drawTarget, discardTarget])) {
					const text = `${target === drawTarget ? `+${draw}摸牌 ` : ""}${target === discardTarget ? `-${discard}弃牌` : ""}`;
					previews.push({ target, text });
				}
				const previewId = get.id();
				yinghunPreview(player, previewId, previews);
				let confirmed;
				try {
					confirmed = await player.chooseBool({ prompt: `英魂：${get.translation(drawTarget)}摸${draw}张，${get.translation(discardTarget)}弃${discard}张，是否确认？（取消重新选择）`, ai: () => true }).forResult();
				} finally {
					yinghunPreview(player, previewId, []);
				}
				if (!confirmed.bool) {
					continue;
				}
				player.logSkill("xxtp_yinghun", [drawTarget, discardTarget], undefined, undefined, { xxtpVoice: false });
				playVoice(player, "sunjian", drawTarget !== discardTarget ? "yinghun_split" : [mode === "摸X弃1" ? "yinghun_draw" : "yinghun_discard", "yinghun_common"], event);
				if (draw && drawTarget.isIn()) {
					await drawTarget.draw(draw);
				}
				if (discard && discardTarget.isIn()) {
					await discardTarget.chooseToDiscard({ position: "he", selectCard: discard, forced: true, prompt: `英魂：弃置${discard}张牌` });
				}
				break;
			}
		},
	},
	xxtp_tianxiang: {
		trigger: { player: "damageBegin4" },
		direct: true,
		filter: (event, player) => player.hasCard(card => get.suit(card, player) === "heart" && lib.filter.cardDiscardable(card, player), "he"),
		async content(event, trigger, player) {
			const value = -xai.damageValue(player, player, trigger.source, trigger.num, trigger.nature) * 5;
			const result = await player
				.chooseToDiscard({ prompt: "天香：弃置一张红桃牌，防止此伤害", position: "he", selectCard: 1, filterCard: (card, owner) => get.suit(card, owner) === "heart", ai: card => get.event().xxtp_value - lib.skill.xxtp_rules.xxtpAI.cardCost(card, get.event().player) })
				.set("xxtp_value", value)
				.forResult();
			if (result.bool) {
				player.logSkill("xxtp_tianxiang", undefined, undefined, undefined, { xxtpVoice: false });
				trigger.cancel();
				playVoice(player, "xiaoqiao", "tianxiang_prevent", event);
			}
		},
		group: ["xxtp_tianxiang_record", "xxtp_tianxiang_give"],
	},
	xxtp_tianxiang_record: {
		trigger: { player: "loseBefore" },
		forced: true,
		popup: false,
		firstDo: true,
		async content(event, trigger, player) {
			// 在离开小乔区域之前保存红颜修正后的花色，不能在弃牌堆重算。
			trigger.xxtp_hearts = trigger.cards.filter(card => get.suit(card, player) === "heart");
		},
	},
	xxtp_tianxiang_give: {
		trigger: { player: "loseAfter", global: ["loseAsyncAfter", "cardsDiscardAfter"] },
		direct: true,
		filter(event, player) {
			return tianxiangGiving(player) && discardedHearts(event, player).length > 0 && game.hasPlayer(target => target !== player);
		},
		async content(event, trigger, player) {
			if (!tianxiangGiving(player)) {
				return;
			}
			const cards = discardedHearts(trigger, player);
			const scores = Object.fromEntries(cards.map(card => [card.cardid, Math.max(-1, ...game.filterPlayer(target => target !== player).map(target => xai.giftScore(player, target, card, trigger)))]));
			const chosen = await player
				.chooseButton({ prompt: "天香：选择一张弃置前为红桃的牌交给其他角色", createDialog: ["天香", cards], selectButton: 1, ai: button => get.event().xxtp_scores[button.link.cardid] ?? -1 })
				.set("xxtp_scores", scores)
				.forResult();
			if (!chosen.bool || chosen.links?.length !== 1) {
				return;
			}
			if (!cards.includes(chosen.links[0])) {
				return;
			}
			const targets = Object.fromEntries(game.filterPlayer(target => target !== player).map(target => [target.playerid, xai.giftScore(player, target, chosen.links[0], trigger)]));
			const result = await player
				.chooseTarget({ prompt: "天香：选择受赠者，本回合结束后其失去1点体力", filterTarget: lib.filter.notMe, ai: target => get.event().xxtp_scores[target.playerid] ?? -1 })
				.set("xxtp_scores", targets)
				.forResult();
			if (!result.bool || result.targets?.length !== 1 || !result.targets[0].isIn() || result.targets[0] === player || get.position(chosen.links[0]) !== "d") {
				return;
			}
			const target = result.targets[0];
			player.logSkill("xxtp_tianxiang", target, undefined, undefined, { xxtpVoice: false });
			const phase = phaseOf(trigger);
			const gaining = target.gain({ cards: chosen.links, animate: "gain2" });
			await gaining;
			// 获得后立即转移出去仍算受赠；被取消的获得事件不登记体力流失。
			if (target.getHistory("gain").includes(gaining) && gaining.getg(target).length) {
				playVoice(player, "xiaoqiao", "tianxiang_give", event);
				recordTianxiang(player, target);
				registerTianxiangLoss(phase, target);
			}
		},
	},
	xxtp_hongyan: {
		locked: true,
		mod: {
			suit(card, suit) {
				if (suit === "spade") {
					return "heart";
				}
			},
		},
	},
	xxtp_piaoling: {
		trigger: { player: "phaseZhunbeiBegin" },
		juexingji: true,
		forced: true,
		init(player) {
			player.markSkill("xxtp_tianxiang_history");
		},
		filter: (event, player) => !player.awakenedSkills.includes("xxtp_piaoling") && !player.storage.xxtp_piaoling_choice && game.filterPlayer(target => target !== player).every(target => tianxiangHistory(player).includes(tianxiangRecipientId(target))),
		async content(event, trigger, player) {
			if (player.awakenedSkills.includes("xxtp_piaoling") || player.storage.xxtp_piaoling_choice) {
				return;
			}
			player.awakenSkill("xxtp_piaoling");
			syncPublicStorage(player, "xxtp_piaoling");
			await player.gainMaxHp(1);
			const reward = await player.chooseControl({ controls: ["回复1点体力", "摸两张牌"], prompt: "飘零：回复1点体力或摸两张牌", ai: () => lib.skill.xxtp_rules.xxtpAI.piaolingReward(get.event().player) }).forResult();
			if (reward.index === 0) {
				await player.recover(1);
			} else {
				await player.draw(2);
			}
			capturePublicState();
			if (!player.isIn()) {
				return;
			}
			// 奖励与能力取舍是两次独立选择；取消、超时或托管也不能跳过能力损失。
			const result = await player.chooseControl({ controls: ["失去天香②", "失去红颜"], prompt: "飘零：选择永久失去一项能力", ai: () => lib.skill.xxtp_rules.xxtpAI.piaolingChoice(get.event().player) }).forResult();
			player.storage.xxtp_piaoling_choice = result.index === 1 ? "hongyan" : "give";
			syncPublicStorage(player, "xxtp_piaoling");
			syncPublicStorage(player, "xxtp_piaoling_choice");
			if (result.index === 1) {
				await player.changeSkills([], ["xxtp_hongyan"]);
			}
			capturePublicState();
			game.log(player, "因〖飘零〗", result.index === 1 ? "失去了〖红颜〗" : "失去了〖天香〗的第二项效果");
			playVoice(player, "xiaoqiao", result.index === 1 ? "piaoling_lose_hongyan" : "piaoling_lose_tianxiang2", event);
		},
	},
	xxtp_fenming: {
		enable: "phaseUse",
		usable: 1,
		filter: (event, player) => player.hasUseTarget({ name: "tiesuo", isCard: true }),
		async content(event, trigger, player) {
			const plan = xai.fenmingPlan(player);
			const result = await player
				.chooseUseTarget({ card: { name: "tiesuo", isCard: true }, forced: true, nopopup: true })
				.set("oncard", (card, owner) => {
					get.event().directHit.addArray(game.players);
					lib.skill.xxtp_voice_cards.playVoice(owner, "chenwu_dongxi", "fenming_common", get.event());
				})
				.set("xxtp_targets", plan.targets)
				.set("ai", target => ((get.event().xxtp_targets ?? get.event().getParent("chooseUseTarget", true)?.xxtp_targets ?? []).includes(target) ? 1 : -1))
				.forResult();
			if (result.bool && !result.targets?.includes(player) && player.isIn()) {
				await player.link(true);
			}
		},
	},
	xxtp_duanxie: {
		trigger: { player: "phaseJieshuBegin" },
		filter: (event, player) => game.hasPlayer(target => target.isLinked() && target.countDiscardableCards(player, "he") > 0),
		check: (event, player) => xai.duanxieWorthwhile(xai.duanxieValue(player)),
		async content(event, trigger, player) {
			const targets = game.filterPlayer(target => target.isLinked()).sortBySeat(player);
			playVoice(player, "chenwu_dongxi", "duanxie_common", event);
			for (const target of targets) {
				if (target.isIn() && target.countDiscardableCards(player, "he")) {
					await player.discardPlayerCard({ target, position: "he", forced: true }).set("ai", button => {
						const event = get.event();
						return lib.skill.xxtp_rules.xxtpAI.duanxieCardScore(event.player, event.target, button.link, event.target !== event.player && button.classList.contains("blank"));
					});
				}
			}
		},
	},
};
