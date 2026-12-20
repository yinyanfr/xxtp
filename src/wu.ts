import { game, get, lib, ui } from "noname";
import { phaseOf, recordTianxiang, registerTianxiangLoss, tianxiangGiving, tianxiangHistory, tianxiangRecipientId } from "./runtime";
import * as xai from "./ai";
import { playVoice } from "./audio";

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
				const mode = await player.chooseControl({ controls: ["摸X弃1", "摸1弃X", "cancel2"], prompt: `英魂：X=${x}，不同目标时X=${Math.max(0, x - 1)}`, ai: () => (plan.score > 0 ? plan.mode : 2) }).forResult();
				if (mode.control === "cancel2") {
					return;
				}
				const first = await player.chooseTarget({ prompt: "英魂：选择摸牌角色", filterTarget: lib.filter.all, ai: target => (target === plan.draw ? 1 : -1) }).forResult();
				if (!first.bool) {
					return;
				}
				const second = await player.chooseTarget({ prompt: "英魂：选择弃牌角色（可以再次选择同一角色）", filterTarget: lib.filter.all, ai: target => (target === plan.discard ? 1 : -1) }).forResult();
				if (!second.bool) {
					return;
				}
				const drawTarget = first.targets[0];
				const discardTarget = second.targets[0];
				const count = Math.max(0, x - (drawTarget === discardTarget ? 0 : 1));
				const draw = mode.index === 0 ? count : 1;
				const discard = mode.index === 0 ? 1 : count;
				const previews: HTMLElement[] = [];
				// 两次独立选择允许同一角色占用两个位置；确认前显示各项数值，不合并净牌差。
				for (const target of new Set([drawTarget, discardTarget])) {
					const text = `${target === drawTarget ? `+${draw}摸牌 ` : ""}${target === discardTarget ? `-${discard}弃牌` : ""}`;
					const node = ui.create.div(".xxtp-yinghun-preview", target, text);
					node.style.cssText = "position:absolute;left:0;top:40%;width:100%;height:auto;z-index:10;background:rgba(0,0,0,.8);color:white;text-align:center;pointer-events:none;";
					previews.push(node);
				}
				let confirmed;
				try {
					confirmed = await player.chooseBool({ prompt: `英魂：${get.translation(drawTarget)}摸${draw}张，${get.translation(discardTarget)}弃${discard}张，是否确认？（取消重新选择）`, ai: () => true }).forResult();
				} finally {
					previews.forEach(node => node.remove());
				}
				if (!confirmed.bool) {
					continue;
				}
				player.logSkill("xxtp_yinghun", [drawTarget, discardTarget]);
				playVoice(player, "sunjian", drawTarget !== discardTarget ? "yinghun_split" : [mode.index === 0 ? "yinghun_draw" : "yinghun_discard", "yinghun_common"], event);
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
			const result = await player.chooseToDiscard({ prompt: "天香：弃置一张红桃牌，防止此伤害", position: "he", selectCard: 1, filterCard: (card, owner) => get.suit(card, owner) === "heart", ai: card => -xai.damageValue(player, player, trigger.source, trigger.num, trigger.nature) * 5 - xai.cardCost(card, player) }).forResult();
			if (result.bool) {
				player.logSkill("xxtp_tianxiang");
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
			const chosen = await player.chooseButton({ prompt: "天香：选择一张弃置前为红桃的牌交给其他角色", createDialog: ["天香", cards], selectButton: 1, ai: button => Math.max(-1, ...game.filterPlayer(target => target !== player).map(target => xai.giftScore(player, target, button.link, trigger))) }).forResult();
			if (!chosen.bool) {
				return;
			}
			const result = await player.chooseTarget({ prompt: "天香：选择受赠者，本回合结束后其失去1点体力", filterTarget: lib.filter.notMe, ai: target => xai.giftScore(player, target, chosen.links[0], trigger) }).forResult();
			if (!result.bool || get.position(chosen.links[0]) !== "d") {
				return;
			}
			const target = result.targets[0];
			player.logSkill("xxtp_tianxiang", target);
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
			const result = await player.chooseControl({ controls: ["失去天香②", "失去红颜"], prompt: "飘零：选择失去一项能力（无额外收益）", ai: () => xai.piaolingChoice(player) }).forResult();
			player.storage.xxtp_piaoling_choice = result.index === 1 ? "hongyan" : "give";
			player.syncStorage("xxtp_piaoling");
			player.syncStorage("xxtp_piaoling_choice");
			if (result.index === 1) {
				await player.changeSkills([], ["xxtp_hongyan"]);
			}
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
					playVoice(owner, "chenwu_dongxi", "fenming_common", get.event());
				})
				.set("ai", target => (plan.targets.includes(target) ? 1 : -1))
				.forResult();
			if (result.bool && !result.targets?.includes(player) && player.isIn()) {
				await player.link(true);
			}
		},
	},
	xxtp_duanxie: {
		trigger: { player: "phaseJieshuBegin" },
		filter: (event, player) => game.hasPlayer(target => target.isLinked() && target.countDiscardableCards(player, "he") > 0),
		check: (event, player) => game.filterPlayer(target => target.isLinked()).reduce((sum, target) => sum + xai.discardValue(player, target), 0) > 0.2,
		async content(event, trigger, player) {
			const targets = game.filterPlayer(target => target.isLinked()).sortBySeat(player);
			playVoice(player, "chenwu_dongxi", "duanxie_common", event);
			for (const target of targets) {
				if (target.isIn() && target.countDiscardableCards(player, "he")) {
					await player.discardPlayerCard({ target, position: "he", forced: true });
				}
			}
		},
	},
};
