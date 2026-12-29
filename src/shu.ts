import { _status, game, get, lib, ui } from "noname";

export const shuSkills: Record<string, any> = {
	xxtp_yijue: {
		enable: ["chooseToUse", "chooseToRespond"],
		position: "hes",
		filterCard: true,
		viewAs: { name: "sha" },
		viewAsFilter: player => player.countCards("hes") > 0,
		mod: {
			targetInRange(card, player) {
				if (card.name === "sha" && get.color(card, player) === "black") {
					return true;
				}
			},
			cardUsable(card) {
				if (card.name === "sha") {
					return Infinity;
				}
			},
		},
	},
	xxtp_danxin: {
		trigger: { player: "phaseUseEnd" },
		forced: true,
		juexingji: true,
		filter(event, player) {
			return !player.awakenedSkills.includes("xxtp_danxin") && player.getHistory("useCard", evt => evt.getParent("phaseUse") === event && evt.card.name === "sha" && get.color(evt.card) === "black").length >= 2;
		},
		async content(event, trigger, player) {
			player.awakenSkill("xxtp_danxin");
			const firstAwakening = lib.skill.xxtp_voice_cards.recordAwakening(player, "xxtp_danxin");
			lib.skill.xxtp_rules.syncPublicStorage(player, "xxtp_danxin");
			await player.gainMaxHp(1);
			const choice = player.isDamaged() && (player.hp <= 2 || -lib.skill.xxtp_rules.xxtpAI.loseHpValue(player, player) > lib.skill.xxtp_rules.xxtpAI.drawValue(player, player, 2)) ? 0 : 1;
			const result = await player
				.chooseControl({ controls: ["回复体力", "摸两张牌"], prompt: "丹心：回复1点体力或摸两张牌", ai: () => get.event().xxtp_choice })
				.set("xxtp_choice", choice)
				.forResult();
			if (result.index === 0) {
				await player.recover(1);
			} else {
				await player.draw(2);
			}
			await player.changeSkills(["xxtp_mashu", "xxtp_wusheng"], ["xxtp_yijue"]);
			lib.skill.xxtp_rules.capturePublicState();
			if (firstAwakening) {
				lib.skill.xxtp_voice_cards.playVoice(player, "guanyu", "danxin_awaken", event);
			}
		},
	},
	xxtp_mashu: {
		locked: true,
		mod: { globalFrom: (from, to, distance) => distance - 1 },
	},
	xxtp_wusheng: {
		enable: ["chooseToUse", "chooseToRespond"],
		position: "hes",
		filterCard: (card, player) => get.color(card, player) === "red",
		viewAs: { name: "sha" },
		viewAsFilter: player => player.hasCard(card => get.color(card, player) === "red", "hes"),
		mod: {
			targetInRange(card, player) {
				if (card.name === "sha" && get.suit(card, player) === "diamond") {
					return true;
				}
			},
		},
	},
	xxtp_paoxiao: {
		locked: true,
		mod: {
			cardUsable(card, player) {
				if (card.name === "sha" || (card.name === "jiu" && !player.hasSkill("jiu"))) {
					return Infinity;
				}
			},
			cardname(card, player) {
				if (player.hasSkill("jiu") && get.position(card) === "h") {
					return "sha";
				}
			},
			cardnature(card, player) {
				if (player.hasSkill("jiu") && get.position(card) === "h") {
					return false;
				}
			},
		},
		// shaMiss 之后贯石斧仍可恢复命中；只在最终未命中且真实闪已满足数量要求时登记。
		trigger: { player: "shaUnhirt" },
		filter: event => event.card?.name === "sha" && event.result?.bool === false && event.shanRequired === 0 && event.responded?.bool === true && event.responded.result === "shaned" && event.responded.card?.name === "shan",
		forced: true,
		popup: false,
		async content(event, trigger, player) {
			trigger.getParent("useCard").xxtp_missed = true;
		},
		group: "xxtp_paoxiao_drink",
	},
	xxtp_paoxiao_drink: {
		trigger: { player: "useCardAfter" },
		forced: true,
		filter: (event, player) => event.card.name === "sha" && event.xxtp_missed && !player.hasSkill("jiu"),
		async content(event, trigger, player) {
			await player.useCard({ card: { name: "jiu", isCard: true }, targets: [player], addCount: false });
		},
	},
	xxtp_shijiu: {
		enable: "phaseUse",
		usable: 1,
		filter: (event, player) => event.type === "phase" && player.hasCard(card => get.type2(card, player) === "trick", "hs"),
		position: "hs",
		filterCard: (card, player) => get.type2(card, player) === "trick",
		viewAs: { name: "jiu" },
	},
	xxtp_qianxi: {
		trigger: { player: "phaseUseBegin" },
		check: () => true,
		async content(event, trigger, player) {
			const drawing = player.draw(1);
			await drawing;
			let placed = false;
			for (let i = 0; i < 2 && player.countCards("h") && player.isIn(); i++) {
				const result = await player
					.chooseCardTarget({
						prompt: `潜袭：放置第${i + 1}张潜袭牌（可取消）`,
						position: "h",
						selectCard: 1,
						filterCard: true,
						filterTarget: (card, owner, target) => owner !== target && !target.storage.xxtp_qianxi_mark,
						ai1(card) {
							const owner = get.event().player;
							if (!owner || !card) {
								return -1;
							}
							const ai = lib.skill.xxtp_rules.xxtpAI;
							const state = { placed: get.event().xxtp_ambush_index || 0 };
							const scores = game.filterPlayer(target => target !== owner && !target.storage.xxtp_qianxi_mark).map(target => ai.ambushPlanValue(owner, target, card, state));
							return Math.max(-1, ...scores);
						},
						ai2(target) {
							const owner = get.event().player;
							if (!owner || !target || !target.isIn()) {
								return 0;
							}
							const ai = lib.skill.xxtp_rules.xxtpAI;
							const card = ui.selected.cards[0];
							const state = { placed: get.event().xxtp_ambush_index || 0 };
							if (!card) {
								return ai.ambushTargetValue(owner, target);
							}
							return ai.ambushPlanValue(owner, target, card, state);
						},
					})
					.set("xxtp_ambush_index", i)
					.forResult();
				if (!result.bool || result.targets?.length !== 1 || result.cards?.length !== 1) {
					break;
				}
				const target = result.targets[0];
				const card = result.cards[0];
				if (!player.getCards("h").includes(card) || target === player || !target.isIn() || lib.skill.xxtp_rules.ambushes.has(target)) {
					continue;
				}
				const color = get.color(card, false);
				await player.lose({ cards: [card], position: ui.special, toStorage: true, visible: false });
				// 失牌触发结算后再次检查目标，不能把标记留在死亡角色身上。
				if (!player.isIn() || !target.isIn() || !player.hasSkill("xxtp_qianxi") || lib.skill.xxtp_rules.ambushes.has(target)) {
					await game.cardsDiscard([card]);
					continue;
				}
				const entry = { owner: player, card };
				lib.skill.xxtp_rules.ambushes.set(target, entry);
				lib.skill.xxtp_rules.xxtpAI.rememberAmbush(entry, color || "");
				target.storage.xxtp_qianxi_mark = true;
				lib.skill.xxtp_rules.syncPublicStorage(target, "xxtp_qianxi_mark");
				target.markSkill("xxtp_qianxi_mark");
				lib.skill.xxtp_rules.capturePublicState();
				placed = true;
				lib.skill.xxtp_voice_cards.playVoice(player, "madai", "qianxi_set", event);
			}
			if (!placed && player.getHistory("gain", gain => gain.getParent("draw", true) === drawing && gain.getg(player).length > 0).length) {
				lib.skill.xxtp_voice_cards.playVoice(player, "madai", "qianxi_draw", event);
			}
		},
		onremove(player) {
			lib.skill.xxtp_rules.clearAmbushes(player);
		},
		group: ["xxtp_qianxi_intercept", "xxtp_qianxi_heal"],
	},
	xxtp_qianxi_intercept: {
		trigger: { global: ["useCard", "respond"] },
		check: (event, player) => lib.skill.xxtp_rules.xxtpAI.ambushCheck(event, player),
		filter(event, player) {
			return lib.skill.xxtp_rules.ambushes.get(event.player)?.owner === player && event.player !== _status.currentPhase && ["red", "black"].includes(get.color(event.card, event.player) || "");
		},
		async content(event, trigger, player) {
			const target = trigger.player;
			const entry = lib.skill.xxtp_rules.ambushes.get(target);
			if (!entry || entry.owner !== player) {
				return;
			}
			lib.skill.xxtp_rules.ambushes.delete(target);
			lib.skill.xxtp_rules.unmarkAmbush(target);
			await player.showCards([entry.card], "潜袭");
			const color = get.color(trigger.card, target);
			const same = get.color(entry.card, false) === color;
			if (same) {
				lib.skill.xxtp_voice_cards.playVoice(player, "madai", "qianxi_match", event);
			}
			await game.cardsDiscard([entry.card]);
			if (same) {
				target.addTempSkill("xxtp_qianxi_block", "phaseAfter");
				target.markAuto("xxtp_qianxi_block", [color]);
				lib.skill.xxtp_rules.capturePublicState();
				if (trigger.name === "useCard") {
					trigger.all_excluded = true;
					trigger.excluded.addArray(trigger.targets);
					// 使用型响应（闪、无懈）同样须让上层询问收到失败结果。
					if (trigger.getParent().result) {
						trigger.getParent().result.bool = false;
					}
				} else {
					if (trigger.getParent().result) {
						trigger.getParent().result.bool = false;
					}
					trigger.result = { bool: false };
					trigger.cancel();
				}
			} else if (trigger.cards?.length) {
				lib.skill.xxtp_rules.recoveries.push({ owner: player, use: trigger, cards: trigger.cards.slice() });
			}
		},
	},
	xxtp_qianxi_heal: {
		trigger: { global: "recoverAfter" },
		check: (event, player) => lib.skill.xxtp_rules.xxtpAI.ambushHeal(event, player, event.xxtp_qianxi_heal_owner_turn),
		filter(event, player) {
			const owned = lib.skill.xxtp_rules.ambushes.get(event.player)?.owner === player;
			if (owned) {
				// 触发瞬间的当前回合决定摸牌数，不能受确认期间回合变化影响。
				event.xxtp_qianxi_heal_owner_turn ??= _status.currentPhase === player;
			}
			return owned;
		},
		async content(event, trigger, player) {
			const entry = lib.skill.xxtp_rules.ambushes.get(trigger.player);
			if (!entry || entry.owner !== player) {
				return;
			}
			const count = (trigger.xxtp_qianxi_heal_owner_turn ?? _status.currentPhase === player) ? 2 : 1;
			lib.skill.xxtp_rules.ambushes.delete(trigger.player);
			lib.skill.xxtp_rules.unmarkAmbush(trigger.player);
			await game.cardsDiscard([entry.card]);
			await player.draw(count);
			lib.skill.xxtp_voice_cards.playVoice(player, "madai", "qianxi_heal", event, `xxtp_madai_qianxi_heal_${count === 2 ? "01" : "02"}`);
		},
	},
};
