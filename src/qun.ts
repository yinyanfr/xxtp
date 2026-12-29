import { game, get, lib } from "noname";

export const qunSkills: Record<string, any> = {
	xxtp_yaowu: {
		trigger: { global: "damageAfter" },
		forced: true,
		silent: true,
		popup: false,
		lastDo: true,
		filter(event, player) {
			return !event.xxtp_yaowu && !event.xxtp_yaowu_scheduled && !event.unreal && event.num > 0 && !!event.source && (event.source === player || event.player === player) && event.player.getHistory("damage").includes(event);
		},
		async content(event, trigger, player) {
			if (trigger.xxtp_yaowu_scheduled) {
				return;
			}
			trigger.xxtp_yaowu_scheduled = true;
			// damageSource 早于 damageEnd；after 队列才在 damageAfter 的全部子结算后执行。
			// 不在登记时比较体力：其他伤害后技能仍可能回复、反伤或移除耀武。
			trigger.insertAfter(
				async function (event, trigger, player) {
					if (event.original.xxtp_yaowu_resolved) {
						return;
					}
					event.original.xxtp_yaowu_resolved = true;
					const { source, player: target } = event.original;
					if (!player.isIn() || !player.hasSkill("xxtp_yaowu") || !source?.isIn() || !target.isIn() || source.hp === target.hp) {
						return;
					}
					const [higher, lower] = source.hp > target.hp ? [source, target] : [target, source];
					player.logSkill("xxtp_yaowu", lower, undefined, undefined, []);
					lib.skill.xxtp_voice_cards.playVoice(player, "huaxiong", lower === player ? "yaowu_disadvantage" : source === player ? "yaowu_attack" : "yaowu_counter", event);
					await lower.damage({ source: higher, num: 1, nocard: true }).set("xxtp_yaowu", true);
				},
				{ player, original: trigger, forceDie: true }
			);
		},
	},
	xxtp_shizhan: {
		enable: "phaseUse",
		usable: 1,
		filterTarget: (card, player, target) => target !== player && target.canUse({ name: "juedou", isCard: true }, player),
		async content(event, trigger, player) {
			lib.skill.xxtp_voice_cards.playVoice(player, "huaxiong", "shizhan_common", event);
			await event.target.useCard({ card: { name: "juedou", isCard: true }, targets: [player] });
		},
	},
	xxtp_duliang: {
		trigger: { global: "phaseDrawBegin1" },
		priority: 10,
		filter: (event, player) => event.player !== player,
		check: (event, player) => lib.skill.xxtp_rules.xxtpAI.levyCheck(event, player),
		marktext: "粮",
		intro: { content: (storage, player) => `共有${lib.skill.xxtp_rules.grainCount(player)}张背面朝上的“粮”（不可查看）` },
		onremove(player) {
			lib.skill.xxtp_rules.clearGrain(player);
		},
		async content(event, trigger, player) {
			// Begin1 即取得粮；通常摸牌数到 Begin2 扣除，之后替换摸牌不追回粮。
			trigger.xxtp_duliang = (trigger.xxtp_duliang || 0) + 1;
			lib.skill.xxtp_voice_cards.playVoice(player, "yuanshu", "duliang_common", event);
			const cards = get.cards(1);
			await game.cardsGotoSpecial(cards);
			if (!player.isIn() || !player.hasSkill("xxtp_duliang")) {
				await game.cardsDiscard(cards);
				return;
			}
			lib.skill.xxtp_rules.grain.set(player, lib.skill.xxtp_rules.grainCards(player).concat(cards));
			lib.skill.xxtp_rules.syncGrain(player);
			player.markSkill("xxtp_duliang");
			lib.skill.xxtp_rules.capturePublicState();
		},
	},
	xxtp_duliang_reduce: {
		trigger: { global: "phaseDrawBegin2" },
		forced: true,
		popup: false,
		charlotte: true,
		filter: (event, player) => player === game.filterPlayer()[0] && event.xxtp_duliang > 0 && !event.numFixed,
		async content(event, trigger, player) {
			trigger.num = Math.max(0, trigger.num - trigger.xxtp_duliang);
		},
	},
	xxtp_yongsi: {
		trigger: { player: ["phaseDrawBegin2", "phaseDiscardBegin"] },
		forced: true,
		filter: (event, player) => lib.skill.xxtp_rules.grainCards(player).length > 0 && (event.name !== "phaseDraw" || !event.numFixed),
		async content(event, trigger, player) {
			const count = lib.skill.xxtp_rules.grainCards(player).length;
			if (trigger.name === "phaseDraw") {
				trigger.num += count;
				lib.skill.xxtp_voice_cards.playVoice(player, "yuanshu", "yongsi_draw", event);
			} else {
				const discarded = await player.chooseToDiscard({ prompt: `庸肆：额外弃置${count}张牌`, position: "he", selectCard: count, forced: true }).forResult();
				if (discarded.bool && discarded.cards?.length) {
					lib.skill.xxtp_voice_cards.playVoice(player, "yuanshu", "yongsi_discard", event);
				}
			}
		},
		group: "xxtp_yongsi_rob",
	},
	xxtp_yongsi_rob: {
		trigger: { player: "damageEnd" },
		forced: true,
		filter: (event, player) => event.source?.isIn() && event.source !== player && lib.skill.xxtp_rules.grainCards(player).length > 0,
		async content(event, trigger, player) {
			const cards = lib.skill.xxtp_rules.grainCards(player);
			const card = cards.randomGet();
			cards.splice(cards.indexOf(card), 1);
			lib.skill.xxtp_rules.syncGrain(player);
			player.markSkill("xxtp_duliang");
			const gaining = trigger.source.gain({ cards: [card], animate: "draw" });
			await gaining;
			if (trigger.source.getHistory("gain").includes(gaining) && gaining.getg(trigger.source).length) {
				lib.skill.xxtp_voice_cards.playVoice(player, "yuanshu", "yongsi_lose_grain", event);
			}
		},
	},
	xxtp_chengdi: {
		trigger: { player: "phaseZhunbeiBegin" },
		forced: true,
		juexingji: true,
		filter: (event, player) => !player.awakenedSkills.includes("xxtp_chengdi") && lib.skill.xxtp_rules.grainCards(player).length > lib.skill.xxtp_rules.factions(),
		async content(event, trigger, player) {
			const x = lib.skill.xxtp_rules.factions();
			player.awakenSkill("xxtp_chengdi");
			const firstAwakening = lib.skill.xxtp_voice_cards.recordAwakening(player, "xxtp_chengdi");
			lib.skill.xxtp_rules.syncPublicStorage(player, "xxtp_chengdi");
			const cards = lib.skill.xxtp_rules.grainCards(player).slice();
			lib.skill.xxtp_rules.grain.delete(player);
			lib.skill.xxtp_rules.syncGrain(player);
			player.unmarkSkill("xxtp_duliang");
			lib.skill.xxtp_rules.capturePublicState();
			await player.gain({ cards, animate: "draw" });
			await player.changeSkills([], ["xxtp_duliang", "xxtp_yongsi"]);
			await player.gainMaxHp(x);
			await player.recover(x);
			player.addSkill("xxtp_benghuai");
			lib.skill.xxtp_rules.capturePublicState();
			if (firstAwakening) {
				lib.skill.xxtp_voice_cards.playVoice(player, "yuanshu", "chengdi_awaken", event);
			}
		},
	},
	xxtp_benghuai: {
		trigger: { player: "phaseJieshuBegin" },
		forced: true,
		filter: (event, player) => game.hasPlayer(target => target.hp < player.hp),
		async content(event, trigger, player) {
			const choice = player.maxHp > player.hp && (player.hp <= 2 || player.maxHp - player.hp >= 2) ? 1 : 0;
			const result = await player
				.chooseControl({ controls: ["失去体力", "减少体力上限"], prompt: "崩坏：失去1点体力或减少1点体力上限", ai: () => get.event().xxtp_choice })
				.set("xxtp_choice", choice)
				.forResult();
			lib.skill.xxtp_voice_cards.playVoice(player, "yuanshu", "benghuai_common", event);
			if (result.index === 0) {
				await player.loseHp(1);
			} else {
				await player.loseMaxHp(1);
			}
		},
	},
	xxtp_langxi: {
		trigger: { player: "phaseZhunbeiBegin" },
		limited: true,
		direct: true,
		async content(event, trigger, player) {
			const result = await player.chooseTarget({ prompt: "狼袭：对一名其他角色造成2点伤害", filterTarget: lib.filter.notMe, ai: target => lib.skill.xxtp_rules.xxtpAI.langxiValue(get.event().player, target) }).forResult();
			if (result.bool && result.targets?.[0]?.isIn() && result.targets[0] !== player) {
				player.awakenSkill("xxtp_langxi");
				lib.skill.xxtp_rules.syncPublicStorage(player, "xxtp_langxi");
				player.logSkill("xxtp_langxi", result.targets, undefined, undefined, []);
				lib.skill.xxtp_voice_cards.playVoice(player, "lijue_guosi", "langxi_common", event);
				await result.targets[0].damage({ source: player, num: 2, nocard: true });
			}
		},
	},
	xxtp_xiongsuan: {
		enable: "phaseUse",
		limited: true,
		filterTarget: lib.filter.all,
		async content(event, trigger, player) {
			const target = event.target;
			player.awakenSkill("xxtp_xiongsuan");
			lib.skill.xxtp_rules.syncPublicStorage(player, "xxtp_xiongsuan");
			if (target !== player) {
				lib.skill.xxtp_voice_cards.playVoice(player, "lijue_guosi", "xiongsuan_other", event);
			}
			await target.damage({ source: player, num: 1, nocard: true });
			await player.draw(3);
			if (!target.isIn() || !player.isIn()) {
				return;
			}
			const skills = lib.skill.xxtp_rules.usedLimited(target);
			const controls = skills.length ? ["恢复限定技", "获得乱武"] : ["获得乱武"];
			const reset = lib.skill.xxtp_rules.xxtpAI.deferredChoice(player, target, skills);
			const result = await player
				.chooseControl({ controls, prompt: "凶算：选择本回合结束后的效果", ai: () => get.event().xxtp_choice })
				.set("xxtp_choice", reset ? "恢复限定技" : "获得乱武")
				.forResult();
			let skill: string | undefined;
			if (result.control === "恢复限定技") {
				const names = skills.map(id => get.translation(id));
				const labels = names.map((name, index) => (names.indexOf(name) === index ? name : `${name}（${index + 1}）`));
				const preferred = reset && skills.includes(reset) ? reset : skills[0];
				const chosen = await player
					.chooseControl({ controls: labels, prompt: "凶算：选择要恢复的限定技实例", ai: () => get.event().xxtp_choice })
					.set("xxtp_choice", labels[skills.indexOf(preferred)])
					.forResult();
				const index = labels.indexOf(chosen.control);
				skill = index >= 0 ? skills[index] : skills[0];
				if (!skill || !skills.includes(skill)) {
					return;
				}
			}
			lib.skill.xxtp_rules.deferXiongsuan(event, target, skill);
			const branch = target !== player ? (skill ? "xiongsuan_restore_other" : "xiongsuan_grant_luanwu") : !skill ? "xiongsuan_grant_self_luanwu" : skill === "xxtp_xiongsuan" ? "xiongsuan_restore_self" : skill === "xxtp_langxi" ? "xiongsuan_restore_self_langxi" : undefined;
			if (branch) {
				lib.skill.xxtp_voice_cards.playVoice(player, "lijue_guosi", branch, event);
			}
		},
	},
	xxtp_luanwu: {
		enable: "phaseUse",
		limited: true,
		init(player, skill) {
			player.storage[skill] ??= false;
		},
		filter: (event, player, id = "xxtp_luanwu") => {
			const phase = event.name === "phaseUse" ? event : event.getParent("phaseUse", true);
			return phase?.player === player && lib.skill.xxtp_rules.luanwuAvailable(player, id) && game.hasPlayer(target => target !== player);
		},
		async content(event, trigger, player) {
			// useSkill 的内容子事件只有 name，没有 skill；父事件的 skill 不会自动复制。
			const id = event.name;
			const phase = event.getParent("phaseUse", true);
			if (phase?.player !== player || !lib.skill.xxtp_rules.luanwuAvailable(player, id)) {
				return;
			}
			// 在响应循环及第一个 await 前原子消费，过时按钮/重复调用也不能再次结算。
			player.awakenSkill(id);
			lib.skill.xxtp_rules.syncPublicStorage(player, id);
			game.log(player, "消耗了〖乱武〗实例", `#g${id}`);
			for (const target of game.filterPlayer(current => current !== player).sortBySeat(player)) {
				if (!target.isIn()) {
					continue;
				}
				const result = await target
					.chooseToUse({
						prompt: "乱武：对距离最近的一名其他角色使用【杀】，否则失去1点体力",
						filterCard(card, owner, evt) {
							return get.name(card) === "sha" && lib.filter.filterCard(card, owner, get.event());
						},
						filterTarget(card, owner, current) {
							if (current === owner || !lib.filter.filterTarget(card, owner, current)) {
								return false;
							}
							const distance = get.distance(owner, current);
							return !game.hasPlayer(other => other !== owner && get.distance(owner, other) < distance);
						},
						ai2(current) {
							const owner = get.event().player;
							if (!owner || !current || !current.isIn()) {
								return 0;
							}
							const ai = lib.skill.xxtp_rules.xxtpAI;
							return ai.damageActionValue(owner, current, owner) - 0.7 - ai.loseHpValue(owner, owner);
						},
					})
					.set("addCount", false)
					.forResult();
				if (!result.bool && target.isIn()) {
					await target.loseHp(1);
				}
			}
		},
	},
};
