import { game, get, lib } from "noname";
import { capturePublicState, rememberDefinition, resetPublicState, restorePublicState, syncPublicStorage } from "./online";

// 实体牌不放入 storage 或 expansion，避免通用标记查看器向任何玩家泄露背面牌。
export const ambushes = new Map<Player, { owner: Player; card: Card }>();
export const grain = new Map<Player, Card[]>();
export const recoveries: { owner: Player; use: GameEvent; cards: Card[] }[] = [];
export const gifts = new Map<GameEvent, Set<Player>>();

export function grainCards(player: Player): Card[] {
	return grain.get(player) ?? [];
}

export function grainCount(player: Player): number {
	return player.storage.xxtp_grain_count ?? grainCards(player).length;
}

export function syncGrain(player: Player): void {
	player.storage.xxtp_grain_count = grainCards(player).length;
	syncPublicStorage(player, "xxtp_grain_count");
}

export function unmarkAmbush(target: Player): void {
	target.storage.xxtp_qianxi_mark = false;
	syncPublicStorage(target, "xxtp_qianxi_mark");
	target.unmarkSkill("xxtp_qianxi_mark");
	capturePublicState();
}

/** 对应技能失去或人物死亡时，由规则清理移出游戏的实体牌。 */
export function clearAmbushes(owner: Player): void {
	if (game.online) {
		return;
	}
	for (const [target, entry] of ambushes) {
		if (entry.owner === owner || target === owner) {
			ambushes.delete(target);
			unmarkAmbush(target);
			game.cardsDiscard([entry.card]);
		}
	}
}

export function clearGrain(player: Player): void {
	if (game.online) {
		return;
	}
	const cards = grainCards(player);
	grain.delete(player);
	syncGrain(player);
	player.unmarkSkill("xxtp_duliang");
	capturePublicState();
	if (cards.length) {
		game.cardsDiscard(cards);
	}
}

export function phaseOf(event: GameEvent): GameEvent {
	return event.getParent("phase")!;
}

function phaseId(phase: GameEvent): string {
	return (phase.xxtp_phase_id ??= `xxtp_phase_${get.id()}`);
}

let instance = 0;

/** UI、AI 与执行入口共用实例状态；不以显示名或每回合次数判断。 */
export function luanwuAvailable(player: Player, id: string): boolean {
	return player.isIn() && player.hasSkill(id) && !player.awakenedSkills.includes(id) && player.storage[id] !== true;
}

/** 恢复已保存的内部 ID 只注册定义，不授予技能或改写已用状态。 */
export function registerLuanwu(id: string): void {
	rememberDefinition(id);
	if (lib.skill[id]) {
		return;
	}
	const base = lib.skill.xxtp_luanwu;
	lib.skill[id] = {
		...base,
		skill_id: id,
		intro: { ...base.intro },
		init(player, skill) {
			player.storage[skill] ??= false;
		},
		filter: (event, player) => base.filter!(event, player, id),
	};
	lib.translate[id] = "乱武";
	lib.translate[`${id}_info`] = lib.translate.xxtp_luanwu_info;
}

/** 凶算每次授予独立的限定技标识，已有同名乱武的状态不变。 */
export function grantLuanwu(target: Player): string {
	let id: string;
	do {
		id = `xxtp_luanwu_instance_${++instance}`;
	} while (lib.skill[id] || [...game.players, ...game.dead].some(player => player.getStorage("xxtp_luanwu_registry").includes(id)));
	registerLuanwu(id);
	game.broadcast(function (skill) {
		lib.skill.xxtp_luanwu_registry.register(skill);
	}, id);
	game.addVideo("xxtp_luanwu_register", target, id);
	const ids = target.getStorage("xxtp_luanwu_registry").slice();
	ids.push(id);
	target.storage.xxtp_luanwu_registry = ids;
	syncPublicStorage(target, "xxtp_luanwu_registry");
	target.addSkill("xxtp_luanwu_registry");
	target.addSkill(id);
	capturePublicState();
	game.log(target, "获得了〖乱武〗实例", `#g${id}`);
	return id;
}

/** 同一凶算内容事件只登记一次，结算记录独立于源角色存续。 */
export function deferXiongsuan(event: GameEvent, target: Player, skill?: string): void {
	if (event.xxtp_deferred) {
		return;
	}
	event.xxtp_deferred = `xxtp_deferred_${get.id()}`;
	const pending = (target.storage.xxtp_deferred_pending ??= []);
	pending.push({ id: event.xxtp_deferred, phase: phaseId(phaseOf(event)), skill });
	syncPublicStorage(target, "xxtp_deferred_pending");
}

/** 持久公开历史与本回合待失血集合分开；按小乔实例保存来源。 */
export function tianxiangHistory(player: Player): string[] {
	return player.getStorage("xxtp_tianxiang_history");
}

/** 录像不还原引擎 playerid，改用受赠时同步到角色自身的稳定历史标识。 */
export function tianxiangRecipientId(player: Player): string {
	return player.storage.xxtp_tianxiang_recipient_id ?? player.playerid!;
}

export function tianxiangGiving(player: Player): boolean {
	return player.storage.xxtp_piaoling_choice !== "give";
}

export function tianxiangPending(player: Player, phase?: GameEvent): boolean {
	const ids = player.getStorage("xxtp_tianxiang_pending");
	return phase ? ids.includes(phase.xxtp_phase_id) || !!gifts.get(phase)?.has(player) : ids.length > 0 || [...gifts.values()].some(set => set.has(player));
}

export function recordTianxiang(player: Player, target: Player): void {
	if (!target.storage.xxtp_tianxiang_recipient_id) {
		target.storage.xxtp_tianxiang_recipient_id = target.playerid!;
		syncPublicStorage(target, "xxtp_tianxiang_recipient_id");
	}
	const recipient = tianxiangRecipientId(target);
	const ids = tianxiangHistory(player).slice();
	if (!ids.includes(recipient)) {
		ids.push(recipient);
		player.storage.xxtp_tianxiang_history = ids;
		syncPublicStorage(player, "xxtp_tianxiang_history");
		player.markSkill("xxtp_tianxiang_history");
		capturePublicState();
	}
}

/** 当前回合待失血单独同步；按回合而非小乔来源去重。 */
export function registerTianxiangLoss(phase: GameEvent, target: Player): void {
	if (!gifts.has(phase)) {
		gifts.set(phase, new Set());
	}
	gifts.get(phase)!.add(target);
	const pending: string[] = target.getStorage("xxtp_tianxiang_pending").slice();
	if (!pending.includes(phaseId(phase))) {
		pending.push(phaseId(phase));
		target.storage.xxtp_tianxiang_pending = pending;
		syncPublicStorage(target, "xxtp_tianxiang_pending");
		target.markSkill("xxtp_tianxiang_pending");
		capturePublicState();
	}
}

/** 永久全局规则不依赖施术者存活或继续持有技能。 */
export const runtimeSkills: Record<string, any> = {
	xxtp_luanwu_registry: {
		charlotte: true,
		register: registerLuanwu,
		init(player) {
			player.getStorage("xxtp_luanwu_registry").forEach(registerLuanwu);
		},
	},
	xxtp_tianxiang_history: {
		charlotte: true,
		marktext: "赠",
		intro: {
			content(storage, player) {
				const others = game.filterPlayer(target => target !== player);
				const seen = tianxiangHistory(player);
				const list = (received: boolean) => get.translation(others.filter(target => seen.includes(tianxiangRecipientId(target)) === received)) || "无";
				return `天香历史受赠（存活角色）<br>已受赠：${list(true)}<br>未受赠：${list(false)}`;
			},
		},
	},
	xxtp_tianxiang_pending: {
		charlotte: true,
		marktext: "香",
		intro: { content: "本回合结束后因〖天香〗失去1点体力（同回合不重复）" },
	},
	xxtp_rules: {
		restorePublicState,
		mod: {
			wuxieEnabled(card, player, target) {
				const use = get.event().getParent("useCard");
				if (use?.xxtp_noWuxie?.includes(target)) {
					return false;
				}
			},
		},
		trigger: { global: ["phaseAfter", "dieAfter"] },
		forced: true,
		popup: false,
		charlotte: true,
		forceDie: true,
		filter: (event, player) => player === game.filterPlayer()[0],
		async content(event, trigger, player) {
			if (trigger.name === "die") {
				clearAmbushes(trigger.player);
				clearGrain(trigger.player);
				return;
			}
			const turn = phaseId(trigger);
			const recipients = new Set([...(gifts.get(trigger) ?? []), ...[...game.players, ...game.dead].filter(target => target.getStorage("xxtp_tianxiang_pending").includes(turn))]);
			gifts.delete(trigger);
			if (recipients.size) {
				for (const target of recipients) {
					target.storage.xxtp_tianxiang_pending = target.getStorage("xxtp_tianxiang_pending").filter(id => id !== turn);
					syncPublicStorage(target, "xxtp_tianxiang_pending");
					if (!target.storage.xxtp_tianxiang_pending.length) {
						target.unmarkSkill("xxtp_tianxiang_pending");
					}
				}
				capturePublicState();
				for (const target of [...recipients].sortBySeat(trigger.player)) {
					if (target.isIn()) {
						await target.loseHp(1);
					}
				}
			}
			const pending = [...game.players, ...game.dead].flatMap(target => (target.storage.xxtp_deferred_pending ?? []).filter(entry => entry.phase === turn).map(entry => ({ ...entry, target })));
			for (const entry of pending) {
				entry.target.storage.xxtp_deferred_pending = entry.target.storage.xxtp_deferred_pending.filter(current => current.id !== entry.id);
				syncPublicStorage(entry.target, "xxtp_deferred_pending");
				const resolved = entry.target.getStorage("xxtp_deferred_resolved").slice();
				if (resolved.includes(entry.id)) {
					continue;
				}
				// 在任何实际恢复/授权之前消费回调，重复投递不得产生第二次效果。
				resolved.push(entry.id);
				entry.target.storage.xxtp_deferred_resolved = resolved;
				syncPublicStorage(entry.target, "xxtp_deferred_resolved");
				if (!entry.target.isIn()) {
					continue;
				}
				if (entry.skill) {
					// 已发动的限定技被引擎禁用，但仍然属于该角色，不能用默认 hasSkill 过滤它。
					if (entry.target.getSkills(null, false, false).includes(entry.skill) && lib.skill[entry.skill]?.limited && !lib.skill[entry.skill]?.juexingji && entry.target.awakenedSkills.includes(entry.skill)) {
						entry.target.restoreSkill(entry.skill);
						syncPublicStorage(entry.target, entry.skill);
						game.log(entry.target, "恢复了限定技实例", `#g${entry.skill}`);
					}
				} else {
					grantLuanwu(entry.target);
				}
			}
			// 无实体牌进入弃牌堆时也释放已完成的回收记录。
			for (let i = recoveries.length - 1; i >= 0; i--) {
				if (recoveries[i].use.finished) {
					recoveries.splice(i, 1);
				}
			}
		},
	},
	xxtp_online_state: {
		trigger: { global: ["gameStart", "phaseBegin", "phaseAfter", "useSkillAfter", "damageAfter", "changeSkillsAfter", "dieAfter"] },
		forced: true,
		silent: true,
		lastDo: true,
		charlotte: true,
		forceDie: true,
		filter: (event, player) => player === game.filterPlayer()[0],
		async content(event, trigger, player) {
			if (trigger.name === "game") {
				ambushes.clear();
				grain.clear();
				recoveries.length = 0;
				gifts.clear();
				resetPublicState();
			}
			capturePublicState();
		},
	},
	xxtp_qianxi_recycle: {
		trigger: { global: "cardsDiscardAfter" },
		forced: true,
		popup: false,
		charlotte: true,
		filter(event, player) {
			const ordering = event.getParent();
			return ordering.name === "orderingDiscard" && recoveries.some(entry => entry.owner === player && entry.use === ordering.relatedEvent);
		},
		async content(event, trigger, player) {
			const ordering = trigger.getParent();
			if (ordering.name !== "orderingDiscard") {
				return;
			}
			const related = ordering.relatedEvent || ordering.getParent();
			// 每名拥有回收效果的角色各自进入触发队列，保留引擎的座次竞争顺序。
			const entries = recoveries.filter(entry => entry.owner === player && entry.use === related);
			for (const entry of entries) {
				recoveries.splice(recoveries.indexOf(entry), 1);
				const cards = entry.cards.filter(card => trigger.cards.includes(card) && get.position(card) === "d");
				if (entry.owner.isIn() && cards.length) {
					await entry.owner.gain({ cards, animate: "gain2" });
				}
			}
		},
	},
	xxtp_qianxi_mark: {
		marktext: "袭",
		intro: { content: "有一张背面朝上的“潜袭”牌（不可查看）" },
	},
	xxtp_qianxi_block: {
		charlotte: true,
		onremove: true,
		mark: true,
		marktext: "禁",
		intro: { content: "本回合不能使用或打出$牌" },
		mod: {
			cardEnabled(card, player) {
				if (player.getStorage("xxtp_qianxi_block").includes(get.color(card, player))) {
					return false;
				}
			},
			cardRespondable(card, player) {
				if (player.getStorage("xxtp_qianxi_block").includes(get.color(card, player))) {
					return false;
				}
			},
			cardSavable(card, player) {
				if (player.getStorage("xxtp_qianxi_block").includes(get.color(card, player))) {
					return false;
				}
			},
		},
	},
};
