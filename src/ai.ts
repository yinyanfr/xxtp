import { _status, game, get, lib, ui } from "noname";

export interface AmbushPlanState {
	placed?: number;
}

export interface YinghunPlan {
	mode: number;
	draw: Player;
	discard: Player;
	score: number;
}

type FenmingEvaluation = { linked: Player[]; discard: number; tactics: number; risk: number; value: number };

type FenmingDiagnostic = { targets: string[]; linked: string[]; discard: number; tactics: number; risk: number; score: number };

export const skillAI = {
	// 仅在埋牌时记录当时已知的颜色；以后只按标记实例查记忆，绝不读取背面实体牌。
	ambushMemory: new WeakMap<object, string>(),
	rememberAmbush(entry: object, color: string): void {
		lib.skill.xxtp_rules.xxtpAI.ambushMemory.set(entry, color);
	},
	clamp: (value: number, min: number, max: number) => Math.max(min, Math.min(max, value)),
	/**
	 * 身份局的局部关系估计。基础引擎的 rawAttitude 会参考未亮明的真实身份，
	 * 因而这里仅使用自身身份、公开身份及对公开主公的历史行动，不调用 realAttitude。
	 * 这不是完整的身份概率模型；没有证据时按八人局先验保守处理。
	 */
	relation(observer: Player, target: Player): number {
		if (observer === target) {
			return 1;
		}
		const lord = game.zhu;
		const own = observer.identity;
		let royal: number;
		if (target === lord || target.identityShown) {
			royal = target.identity === "zhu" || target.identity === "zhong" ? 1 : target.identity === "fan" ? -1 : 0;
		} else {
			let evidence = 0;
			if (lord) {
				evidence -= target
					.getAllHistory("sourceDamage")
					.filter(event => event.player === lord)
					.reduce((sum, event) => sum + event.num * 0.65, 0);
				for (const event of target.getAllHistory("useCard")) {
					if (!event.targets?.includes(lord)) {
						continue;
					}
					if (["tao", "wuzhong", "wugu", "yuanjiao"].includes(event.card.name)) {
						evidence += 0.45;
					} else if (["sha", "juedou", "huogong", "guohe", "shunshou", "lebu", "bingliang"].includes(event.card.name)) {
						evidence -= 0.3;
					}
				}
			}
			royal = lib.skill.xxtp_rules.xxtpAI.clamp(-0.15 + evidence, -0.95, 0.95);
		}
		if (own === "fan") {
			return -royal;
		}
		if (own === "nei") {
			if (game.players.length <= 2) {
				return -1;
			}
			// 只用公开强度估算局势，避免 situation/population 读取隐藏身份。
			const balance = game.filterPlayer().reduce((sum, current) => {
				if (current === observer) {
					return sum;
				}
				const side = current === lord ? 1 : current.identityShown ? (["zhu", "zhong"].includes(current.identity) ? 1 : current.identity === "fan" ? -1 : 0) : 0;
				return sum + side * (current.hp + current.countCards("h") * 0.4);
			}, 0);
			return target === lord ? (lord.hp <= 2 ? 0.9 : 0.2) : -royal * lib.skill.xxtp_rules.xxtpAI.clamp(balance / 6, -0.8, 0.8) - 0.12;
		}
		return royal;
	},
	/** 仅对已知牌调用：自己的牌、公开装备、当前展示/使用/弃置的牌。 */
	cardCost(card: Card, owner: Player): number {
		const name = get.name(card, owner);
		let value = Number(lib.card[name]?.ai?.basic?.value);
		if (!Number.isFinite(value)) {
			value = name === "sha" ? 4.5 : 5;
		}
		if (name === "tao") {
			value = owner.hp <= 2 ? 10 : 8;
		} else if (name === "shan") {
			value = owner.hp <= 2 ? 8 : 6;
		}
		// 醉酒后的有效牌名都是杀，仍保留实体资源在酒效结束后恢复的机会成本。
		if (owner.hasSkill("xxtp_paoxiao") && owner.hasSkill("jiu") && get.position(card) === "h") {
			value = Math.max(value, card.name === "tao" ? 9 : card.name === "shan" ? 7 : 4);
		}
		return lib.skill.xxtp_rules.xxtpAI.clamp(value, -3, 12);
	},
	drawValue(observer: Player, target: Player, count = 1): number {
		const capacity = Math.max(0, target.hp + 2 - target.countCards("h"));
		const marginal = target.countCards("h") === 0 ? 1.35 : 1;
		return lib.skill.xxtp_rules.xxtpAI.relation(observer, target) * (Math.min(count, capacity) * marginal + Math.max(0, count - capacity) * 0.35);
	},
	/** 失血与伤害分开；濒死风险不会用尚未摸到的牌或他人暗牌抵销。 */
	loseHpValue(observer: Player, target: Player, count = 1): number {
		return lib.skill.xxtp_rules.xxtpAI.projectedHpValue(observer, target, target.hp, count);
	},
	projectedHpValue(observer: Player, target: Player, hp: number, count: number): number {
		if (count <= 0) {
			return 0;
		}
		let cost = count * 1.4;
		if (hp - count <= 0) {
			cost += 7 + count;
		} else if (hp - count === 1) {
			cost += 1.8;
		}
		if (target === game.zhu && observer.identity !== "nei") {
			cost *= 1.8;
		}
		return -lib.skill.xxtp_rules.xxtpAI.relation(observer, target) * cost;
	},
	/**
	 * 公开状态的事件式近似，不改变任何事件/随机数/牌堆。
	 * 防伤、连环和伤害后技能仅作期望修正，不声称穷举其他扩展的所有结算。
	 */
	damageValue(observer: Player, target: Player, source?: Player, count = 1, nature?: string, follow = true): number {
		// 宿主会无参数调用目标评分函数探测选择；空目标按中性0处理。
		if (!observer || !target) {
			return 0;
		}
		const actual = Math.max(0, count - (target.hujia || 0));
		let value = lib.skill.xxtp_rules.xxtpAI.loseHpValue(observer, target, actual);
		if (lib.skill.xxtp_rules.xxtpAI.tianxiangProtection(observer, target)) {
			value *= 0.55;
		}
		if (target.hp > actual) {
			if (target.hasSkill("xxtp_wangxi")) {
				value += lib.skill.xxtp_rules.xxtpAI.drawValue(observer, target, actual);
			}
			if (target.hasSkill("xxtp_ganglie") && source && source !== target) {
				value -= lib.skill.xxtp_rules.xxtpAI.relation(observer, source) * actual * 0.9 * (lib.skill.xxtp_rules.xxtpAI.relation(observer, target) * lib.skill.xxtp_rules.xxtpAI.relation(observer, source) < 0 ? 1 : 0.1);
			}
			if (target.hasSkill("xxtp_yongsi") && source && source !== target && lib.skill.xxtp_rules.grainCount(target)) {
				value += lib.skill.xxtp_rules.xxtpAI.drawValue(observer, source) - lib.skill.xxtp_rules.xxtpAI.drawValue(observer, target) * 0.3;
			}
			if (follow && source && source !== target && (source.hasSkill("xxtp_yaowu") || target.hasSkill("xxtp_yaowu"))) {
				value += lib.skill.xxtp_rules.xxtpAI.yaowuFollowValue(observer, target, source, actual, count);
			}
		}
		if (follow && nature && target.isLinked()) {
			for (const other of game.filterPlayer(current => current !== target && current.isLinked())) {
				value += lib.skill.xxtp_rules.xxtpAI.damageValue(observer, other, source, count, nature, false);
			}
		}
		return value;
	},
	/**
	 * 按第一段之后的血线估算独立追加伤害；卖血后的资源与体力变化只作不确定分支，
	 * 不把未知桃当作实牌，也不改写角色状态来运行真实触发链。
	 * @param actual 第一段预计扣除护甲后的伤害量。
	 * @param count 第一段未扣护甲的伤害量；零表示伤害未发生，失血为零不代表伤害未发生。
	 * @returns 从观察者立场估计的追加收益及原伤害后资源修正，不是击杀概率。
	 */
	yaowuFollowValue(observer: Player, target: Player, source: Player, actual = 1, count = 1): number {
		if (count <= 0 || actual < 0 || target.hp <= actual || source === target) {
			return 0;
		}
		const maixie = target.hasSkillTag("maixie");
		const retaliation = target.hasSkill("xxtp_ganglie") || target.hasSkill("ganglie") || target.hasSkill("reganglie");
		const branches =
			maixie || retaliation
				? [
						{ sourceHp: source.hp, targetHp: target.hp - actual, weight: 0.5 },
						{ sourceHp: source.hp, targetHp: Math.min(target.maxHp, target.hp - actual + 1), weight: 0.25 },
						{ sourceHp: source.hp - 1, targetHp: target.hp - actual, weight: 0.25 },
					]
				: [{ sourceHp: source.hp, targetHp: target.hp - actual, weight: 1 }];
		let value = maixie ? lib.skill.xxtp_rules.xxtpAI.drawValue(observer, target, Math.min(3, actual + 1)) * 0.45 : 0;
		for (const branch of branches) {
			if (branch.sourceHp <= 0 || branch.sourceHp === branch.targetHp) {
				continue;
			}
			const lower = branch.sourceHp > branch.targetHp ? target : source;
			const hp = lower === target ? branch.targetHp : branch.sourceHp;
			const armor = lower === target ? Math.max(0, (target.hujia || 0) - count) : source.hujia || 0;
			const damage = Math.max(0, 1 - armor);
			let next = lib.skill.xxtp_rules.xxtpAI.projectedHpValue(observer, lower, hp, damage);
			// 首次卖血获得的救援/防御资源使第二段致死不再可信，但也不保证必有桃。
			if (lower === target && maixie && hp <= damage) {
				next *= 0.55;
			}
			if (lib.skill.xxtp_rules.xxtpAI.tianxiangProtection(observer, lower)) {
				next *= 0.55;
			}
			if (damage > 0 && lower.hasSkill("xxtp_wangxi")) {
				next += lib.skill.xxtp_rules.xxtpAI.drawValue(observer, lower);
			}
			value += branch.weight * next;
		}
		return value;
	},
	tianxiangProtection(observer: Player, target: Player): boolean {
		if (!target.hasSkill("xxtp_tianxiang")) {
			return false;
		}
		// 失去红颜后，本人的黑桃不再虚构为可用防伤材料；他人只查手牌数和公开装备。
		return observer === target ? target.hasCard(card => get.suit(card, target) === "heart" && lib.filter.cardDiscardable(card, target), "he") : target.countCards("h") > 0 || target.getCards("e").some(card => get.suit(card, target) === "heart");
	},
	HUAXIONG_PRESSURE_HP: 4,
	HUAXIONG_PRESSURE_PER_HP: 0.9,
	HUAXIONG_PRESSURE_PROGRESS_CAP: 2,
	HUAXIONG_RECOVERY_PER_HP: 0.3,
	HUAXIONG_RESCUE_THREAT: 0.45,
	HUAXIONG_HEAL_THREAT_CAP: 1.8,
	pressureDistance(hp: number): number {
		return Math.max(0, hp - lib.skill.xxtp_rules.xxtpAI.HUAXIONG_PRESSURE_HP);
	},
	opposingConfidence(observer: Player, target: Player): number {
		if (observer === target || !target.isIn() || !target.hasSkill("xxtp_yaowu")) {
			return 0;
		}
		const side = lib.skill.xxtp_rules.xxtpAI.relation(observer, target);
		const knownSide = target === game.zhu || target.identityShown;
		if (side < 0) {
			return lib.skill.xxtp_rules.xxtpAI.clamp(-side, 0, 1);
		}
		// 已亮明的内奸仍是中长期对手；保留有限警惕，但不按当前死敌满额处理。
		if (target.identityShown && target.identity === "nei" && observer.identity !== "nei") {
			return game.filterPlayer().length <= 3 ? 0.7 : 0.35;
		}
		// 尚未公开且证据不足时保留小幅警惕；已公开或关系已经明确为友方则不施加压血权重。
		return knownSide ? 0 : lib.skill.xxtp_rules.xxtpAI.clamp(0.25 - Math.abs(side), 0, 0.25);
	},
	pressureSafetyScale(source: Player, recoil: number): number {
		if (!source.isIn() || source.hp <= 0) {
			return 0;
		}
		const remaining = source.hp - recoil;
		if (remaining <= 0) {
			return 0;
		}
		return remaining === 1 ? 0.35 : remaining === 2 ? 0.7 : 1;
	},
	pressureGain(observer: Player, target: Player, beforeHp: number, afterHp: number, source: Player, recoil = 0): number {
		const confidence = lib.skill.xxtp_rules.xxtpAI.opposingConfidence(observer, target);
		if (!confidence || afterHp >= beforeHp) {
			return 0;
		}
		const progress = lib.skill.xxtp_rules.xxtpAI.pressureDistance(beforeHp) - lib.skill.xxtp_rules.xxtpAI.pressureDistance(afterHp);
		if (progress <= 0) {
			return 0;
		}
		return Math.min(progress, lib.skill.xxtp_rules.xxtpAI.HUAXIONG_PRESSURE_PROGRESS_CAP) * lib.skill.xxtp_rules.xxtpAI.HUAXIONG_PRESSURE_PER_HP * confidence * lib.skill.xxtp_rules.xxtpAI.pressureSafetyScale(source, recoil);
	},
	/**
	 * 估算一次伤害后华雄及耀武追加伤害的预期结果。只使用公开能力、当前体力与估测，
	 * 不读取他人暗牌、隐藏身份或未来牌堆，也不执行真实结算。
	 */
	huaxiongDamageProjection(observer: Player, target: Player, source: Player, count = 1): { hp: number; recoil: number } {
		let actual = Math.max(0, count - (target.hujia || 0));
		if (actual <= 0) {
			return { hp: target.hp, recoil: 0 };
		}
		if (lib.skill.xxtp_rules.xxtpAI.tianxiangProtection(observer, target)) {
			actual *= 0.55;
		}
		// 清俭只接替大于1点的伤害；按公开技能与血线保守折算，不假设必然触发。
		const guarded = count > 1 && game.hasPlayer(current => current !== target && current !== source && current.isIn() && current.hasSkill("xxtp_qingjian_guard") && current.hp > actual && lib.skill.xxtp_rules.xxtpAI.relation(observer, current) * lib.skill.xxtp_rules.xxtpAI.relation(observer, target) > 0.15);
		if (guarded) {
			actual *= 0.6;
		}
		let hp = Math.max(0, target.hp - actual);
		let recoil = 0;
		if (hp > 0 && source !== target && source.isIn()) {
			if (source.hp > hp) {
				const armor = Math.max(0, (target.hujia || 0) - count);
				let extra = Math.max(0, 1 - armor);
				if (lib.skill.xxtp_rules.xxtpAI.tianxiangProtection(observer, target)) {
					extra *= 0.55;
				}
				hp = Math.max(0, hp - extra);
			} else if (source.hp < hp) {
				let damage = Math.max(0, 1 - (source.hujia || 0));
				if (lib.skill.xxtp_rules.xxtpAI.tianxiangProtection(observer, source)) {
					damage *= 0.55;
				}
				recoil = damage;
			}
		}
		return { hp, recoil };
	},
	/** 一次伤害行动对非己方华雄的跨回合压制收益；不包含即时伤害或耀武反伤。 */
	huaxiongDamagePressure(observer: Player, target: Player, source: Player = observer, count = 1, nature?: string): number {
		const canChain = !!(nature && target.isLinked());
		if (!target.hasSkill("xxtp_yaowu") && !canChain) {
			return 0;
		}
		const visited = new Set<Player>();
		let value = 0;
		const visit = (current: Player, linked: boolean) => {
			if (visited.has(current)) {
				return;
			}
			visited.add(current);
			if (current.hasSkill("xxtp_yaowu")) {
				const projection = lib.skill.xxtp_rules.xxtpAI.huaxiongDamageProjection(observer, current, source, count);
				value += lib.skill.xxtp_rules.xxtpAI.pressureGain(observer, current, current.hp, projection.hp, source, projection.recoil);
			}
			if (!linked || !nature || !current.isLinked()) {
				return;
			}
			for (const other of game.filterPlayer(player => player !== current && player.isLinked())) {
				visit(other, false);
			}
		};
		visit(target, true);
		return value;
	},
	/** 合法体力流失对华雄的压制收益；不触发、不假设触发耀武。 */
	huaxiongLoseHpPressure(observer: Player, target: Player, source: Player = observer, count = 1): number {
		if (!target.hasSkill("xxtp_yaowu") || count <= 0) {
			return 0;
		}
		return lib.skill.xxtp_rules.xxtpAI.pressureGain(observer, target, target.hp, Math.max(0, target.hp - count), source);
	},
	/**
	 * 对非己方华雄治疗会重建其高体力优势；4点以下另按恢复进度与濒死救援计重建风险。
	 * 不禁止救援，只抵消额外的长期收益，并与“压至4血”进度分开计算。
	 */
	huaxiongHealPressure(observer: Player, target: Player, source: Player = observer, count = 1): number {
		if (!target.hasSkill("xxtp_yaowu") || count <= 0 || target.hp >= target.maxHp) {
			return 0;
		}
		const after = Math.min(target.maxHp, target.hp + count);
		const restored = lib.skill.xxtp_rules.xxtpAI.pressureDistance(after) - lib.skill.xxtp_rules.xxtpAI.pressureDistance(target.hp);
		const lowBefore = lib.skill.xxtp_rules.xxtpAI.clamp(target.hp, 0, lib.skill.xxtp_rules.xxtpAI.HUAXIONG_PRESSURE_HP);
		const lowAfter = lib.skill.xxtp_rules.xxtpAI.clamp(after, 0, lib.skill.xxtp_rules.xxtpAI.HUAXIONG_PRESSURE_HP);
		let threat = Math.max(0, lowAfter - lowBefore) * lib.skill.xxtp_rules.xxtpAI.HUAXIONG_RECOVERY_PER_HP;
		if (target.hp <= 0 && after > 0) {
			threat += lib.skill.xxtp_rules.xxtpAI.HUAXIONG_RESCUE_THREAT;
		}
		threat += Math.min(restored, lib.skill.xxtp_rules.xxtpAI.HUAXIONG_PRESSURE_PROGRESS_CAP) * lib.skill.xxtp_rules.xxtpAI.HUAXIONG_PRESSURE_PER_HP;
		return Math.min(threat, lib.skill.xxtp_rules.xxtpAI.HUAXIONG_HEAL_THREAT_CAP) * lib.skill.xxtp_rules.xxtpAI.opposingConfidence(observer, target);
	},
	/** 在行动外层合并即时伤害与一次专项压制收益；不要嵌入递归的 damageValue。 */
	damageActionValue(observer: Player, target: Player, source: Player = observer, count = 1, nature?: string, follow = true): number {
		if (!observer || !target) {
			return 0;
		}
		const value = lib.skill.xxtp_rules.xxtpAI.damageValue(observer, target, source, count, nature, follow);
		return source ? value + lib.skill.xxtp_rules.xxtpAI.huaxiongDamagePressure(observer, target, source, count, nature) : value;
	},
	/** 响应量只对本人读取手牌；他人按牌数和公开转换能力估计。 */
	shaCount(observer: Player, target: Player): number {
		if (observer === target) {
			return target.getCards("hes").filter(card => {
				if (!lib.filter.cardRespondable(card, target)) {
					return false;
				}
				return get.name(card, target) === "sha" || target.hasSkill("xxtp_yijue") || ((target.hasSkill("xxtp_wusheng") || target.hasSkill("wusheng")) && get.color(card, target) === "red");
			}).length;
		}
		const rate = target.hasSkill("xxtp_yijue") || (target.hasSkill("xxtp_paoxiao") && target.hasSkill("jiu")) ? 1 : target.hasSkill("xxtp_wusheng") || target.hasSkill("wusheng") ? 0.55 : 0.28;
		const equipment = target.hasSkill("xxtp_yijue") ? target.countCards("e") : target.hasSkill("xxtp_wusheng") || target.hasSkill("wusheng") ? target.getCards("e").filter(card => get.color(card, target) === "red").length : 0;
		return target.countCards("h") * rate + equipment;
	},
	discardValue(observer: Player, target: Player, count = 1, extra = 0): number {
		const available = target.countDiscardableCards(observer, "he") + extra;
		if (!available) {
			return 0;
		}
		// 自选弃置与指定弃置都不假设能看见或挑中他人的关键手牌。
		const benefit = Math.min(count, available) * (target.countCards("h") + extra <= count ? 1.05 : 0.75);
		return -lib.skill.xxtp_rules.xxtpAI.relation(observer, target) * benefit;
	},
	bestIndex(scores: number[]): number {
		return scores.indexOf(Math.max(...scores));
	},
	/** 李典资源分配专用关系；内奸不会因主公默认正关系而持续补给优势方。 */
	lidianRelation(player: Player, target: Player): number {
		if (player.identity === "nei" && target === game.zhu && game.players.length > 2) {
			const pressure = lib.skill.xxtp_rules.xxtpAI.neiPublicBalance(player);
			return target.hp <= 2 ? Math.max(0.2, -pressure) : -pressure;
		}
		return lib.skill.xxtp_rules.xxtpAI.relation(player, target);
	},
	WANGXI_EPSILON: 0.05,
	WANGXI_ACTIVE_BRANCH: "摸牌交牌",
	WANGXI_BOTTOM_BRANCH: "对方获底牌",
	WANGXI_CANCEL: "cancel2",
	/** 只按公开身份、公开行为及接近中立的有限证据区分明确敌友，不读取隐藏身份。 */
	lidianEnemy(player: Player, target: Player): boolean {
		return target.identityShown || target === game.zhu ? lib.skill.xxtp_rules.xxtpAI.lidianRelation(player, target) <= -0.35 : lib.skill.xxtp_rules.xxtpAI.lidianRelation(player, target) <= -0.5;
	},
	lidianFriend(player: Player, target: Player): boolean {
		return lib.skill.xxtp_rules.xxtpAI.lidianRelation(player, target) >= 0.2;
	},
	lidianCanGiveBottom(player: Player, target: Player): boolean {
		return !!player && !!target && player !== target && player.isIn() && target.isIn() && !lib.skill.xxtp_rules.xxtpAI.lidianEnemy(player, target) && lib.skill.xxtp_rules.xxtpAI.lidianFriend(player, target);
	},
	/** 只接受本人的牌或合法观看的牌；对收牌者只查询公开状态和转换能力。 */
	lidianCardValue(card: Card, target: Player): number {
		let value = lib.skill.xxtp_rules.xxtpAI.cardCost(card, target) / 5;
		const name = get.name(card, target);
		if (name === "tao" && target.isDamaged()) {
			value += target.hp <= 2 ? 0.7 : 0.3;
		} else if (name === "shan" && target.hp <= 2 && target.countCards("h") <= 2) {
			value += 0.5;
		} else if (target.hasSkill("xxtp_yijue") || (target.hasSkill("xxtp_wusheng") && ["heart", "diamond"].includes(card.suit || ""))) {
			value += 0.25;
		}
		return value * (target.countCards("h") === 0 ? 1.25 : target.countCards("h") > target.hp + 2 ? 0.65 : 1);
	},
	/** 依据公开装备、技能、当前回合和血线估计目标即刻利用新牌的风险。 */
	wangxiTargetPressure(player: Player, target: Player): number {
		if (!lib.skill.xxtp_rules.xxtpAI.lidianEnemy(player, target) || !target.isIn()) {
			return 0;
		}
		const current = target === _status.currentPhase;
		let pressure = 0;
		const crossbow = target.getCards("e").some(card => get.name(card, target) === "zhuge");
		const potentialSha = lib.skill.xxtp_rules.xxtpAI.shaCount(player, target);
		if (current && potentialSha > 0) {
			pressure += Math.min(1.2, potentialSha * (crossbow ? 0.65 : 0.35));
		}
		if (crossbow) {
			pressure += current ? 0.7 : 0.2;
		}
		if (target.hasSkill("xxtp_yijue") || target.hasSkill("xxtp_wusheng") || target.hasSkill("wusheng")) {
			pressure += 0.25;
		}
		return Math.min(pressure, 2.3);
	},
	offensiveCard(card: Card, target: Player): boolean {
		const name = get.name(card, target);
		return ["sha", "jiu", "juedou", "guohe", "shunshou", "lebu", "bingliang", "wuxie"].includes(name) || get.subtype(card, target) === "equip1" || name === "zhuge";
	},
	defensiveCard(card: Card, target: Player): boolean {
		const name = get.name(card, target);
		return ["shan", "tao", "wuxie"].includes(name) || get.subtype(card, target) === "equip2";
	},
	/** 收牌者实际能利用的价值：敌方计入进攻/保命反噬，友方计入补牌和技能配合。 */
	lidianRecipientValue(card: Card, player: Player, target: Player): number {
		let value = lib.skill.xxtp_rules.xxtpAI.lidianCardValue(card, target);
		const side = lib.skill.xxtp_rules.xxtpAI.lidianRelation(player, target);
		const pressure = lib.skill.xxtp_rules.xxtpAI.wangxiTargetPressure(player, target);
		if (side < 0) {
			if (lib.skill.xxtp_rules.xxtpAI.offensiveCard(card, target)) {
				value += pressure * (lib.skill.xxtp_rules.xxtpAI.cardIsSharableAttack(card, target) ? 1 : 0.45);
			}
			if (lib.skill.xxtp_rules.xxtpAI.defensiveCard(card, target) && target.hp <= 2) {
				value += 0.45;
			}
		} else if (side > 0) {
			if (lib.skill.xxtp_rules.xxtpAI.offensiveCard(card, target) && target === _status.currentPhase && target.countCards("h") < Math.max(2, target.hp)) {
				value += 0.2;
			}
			if (lib.skill.xxtp_rules.xxtpAI.defensiveCard(card, target) && target.hp <= 2) {
				value += 0.25;
			}
		}
		return value;
	},
	cardIsSharableAttack(card: Card, target: Player): boolean {
		const name = get.name(card, target);
		return name === "sha" || name === "jiu" || name === "juedou" || get.subtype(card, target) === "equip1" || target.hasSkill("xxtp_yijue") || target.hasSkill("xxtp_wusheng") || target.hasSkill("wusheng");
	},
	lidianBottomValue(player: Player, target: Player, bottom: Card[]): number {
		const known = bottom.slice(0, 2);
		const side = lib.skill.xxtp_rules.xxtpAI.lidianRelation(player, target);
		const unknown = Math.abs(lib.skill.xxtp_rules.xxtpAI.drawValue(target, target, 2 - known.length));
		const knownValue = known.reduce((sum, card) => sum + lib.skill.xxtp_rules.xxtpAI.lidianRecipientValue(card, player, target), 0);
		return side * (knownValue + unknown);
	},
	/** 实际交牌与摸二交一计划共用边际评价，不限定为新摸到的牌。 */
	wangxiGiveScore(card: Card, player: Player, target: Player): number {
		if (!player || !target || !card) {
			return -10;
		}
		let cost = lib.skill.xxtp_rules.xxtpAI.lidianCardValue(card, player);
		const name = get.name(card, player);
		if (player.hp <= 2 && ["tao", "shan", "jiu"].includes(name || "") && player.getCards("h").filter(current => get.name(current, player) === name).length <= 1) {
			cost += 1.5;
		}
		return lib.skill.xxtp_rules.xxtpAI.lidianRelation(player, target) * lib.skill.xxtp_rules.xxtpAI.lidianRecipientValue(card, player, target) - cost;
	},
	unknownWangxiGiveScore(player: Player, target: Player): number {
		const side = lib.skill.xxtp_rules.xxtpAI.lidianRelation(player, target);
		if (side < -0.2) {
			return side * (1 + lib.skill.xxtp_rules.xxtpAI.wangxiTargetPressure(player, target) * 0.65) - 1;
		}
		return side - 1;
	},
	wangxiScores(player: Player, target: Player, bottom = lib.skill.xxtp_rules.lidianBottom(player), active = false): number[] {
		if (!player || !target || player === target || !player.isIn() || !target.isIn()) {
			return [-10, -Infinity, 0];
		}
		const side = lib.skill.xxtp_rules.xxtpAI.lidianRelation(player, target);
		const transfer = player.getCards("he").map(card => lib.skill.xxtp_rules.xxtpAI.wangxiGiveScore(card, player, target));
		// 现有牌之外仍可交出新摸牌；未知牌只按期望计，不提前访问牌堆。
		const give = Math.max(lib.skill.xxtp_rules.xxtpAI.unknownWangxiGiveScore(player, target), ...transfer);
		const share = lib.skill.xxtp_rules.xxtpAI.drawValue(player, player, 2) + give;
		let bottomValue = lib.skill.xxtp_rules.xxtpAI.lidianBottomValue(player, target, bottom);
		// 明确敌方硬性排除单向补二；身份未明也不因未知默认援助。
		if (lib.skill.xxtp_rules.xxtpAI.lidianCanGiveBottom(player, target)) {
			if (!active && bottom.length && lib.skill.xxtp_rules.xunxunReady(get.event(), player)) {
				const reserved = Math.max(0, ...game.filterPlayer(current => current !== player).map(current => lib.skill.xxtp_rules.xxtpAI.lidianBottomValue(player, current, bottom)));
				// 当前给牌若不如保留给结束阶段的受益人，计入有界机会成本，不禁止原伤害分支。
				bottomValue -= Math.max(0, reserved - bottomValue) * 0.5;
			}
		} else {
			bottomValue = -Infinity;
		}
		return [share, bottomValue, 0];
	},
	wangxiPlan(player: Player, target: Player, active = false, bottom = lib.skill.xxtp_rules.lidianBottom(player)): { control: string; value: number } {
		const self = lib.skill.xxtp_rules.xxtpAI;
		if (!player || !target || player === target || !player.isIn() || !target.isIn()) {
			return { control: self.WANGXI_CANCEL, value: 0 };
		}
		const scores = self.wangxiScores(player, target, bottom, active);
		const candidates = [{ control: self.WANGXI_ACTIVE_BRANCH, score: scores[0] }];
		// 第二层过滤：即使评分 helper 以后被改动，已判敌方或未判友方也不能进入候选。
		if (self.lidianCanGiveBottom(player, target)) {
			candidates.push({ control: self.WANGXI_BOTTOM_BRANCH, score: scores[1] });
		}
		let best = { control: self.WANGXI_CANCEL, value: 0 };
		for (const candidate of candidates) {
			if (!Number.isFinite(candidate.score) || candidate.score <= self.WANGXI_EPSILON) {
				continue;
			}
			if (candidate.score > best.value) {
				best = { control: candidate.control, value: candidate.score };
			}
		}
		return best;
	},
	wangxiChoice(player: Player, target: Player, active = false): string {
		return lib.skill.xxtp_rules.xxtpAI.wangxiPlan(player, target, active).control;
	},
	wangxiTargetValue(player: Player, target: Player): number {
		const plan = lib.skill.xxtp_rules.xxtpAI.wangxiPlan(player, target, true);
		return plan.control === lib.skill.xxtp_rules.xxtpAI.WANGXI_CANCEL ? -1 : plan.value;
	},
	xunxunReselectValue(player: Player): number {
		return lib.skill.xxtp_rules.xxtpAI.drawValue(player, player, 2) + 0.45 + (player.hp <= 2 && player.countCards("h") < 2 ? 0.4 : 0);
	},
	/** 结束阶段只比较期望与本人底牌记忆；选择重新选牌之前不观看新四张。 */
	xunxunEndPlan(player: Player): { control: string; value: number } {
		let value = Math.max(0, lib.skill.xxtp_rules.xxtpAI.xunxunReselectValue(player));
		let control = value > lib.skill.xxtp_rules.xxtpAI.WANGXI_EPSILON ? "重新选牌" : "cancel2";
		for (const target of game.filterPlayer(current => current !== player)) {
			const plan = lib.skill.xxtp_rules.xxtpAI.wangxiPlan(player, target, true);
			if (plan.control === lib.skill.xxtp_rules.xxtpAI.WANGXI_CANCEL) {
				continue;
			}
			if (plan.value > value + lib.skill.xxtp_rules.xxtpAI.WANGXI_EPSILON) {
				value = plan.value;
				control = "主动忘隙";
			}
		}
		return { control, value };
	},
	/** 发动前仅使用通常摸牌数和期望，不能读取尚未观看的牌。 */
	xunxunCheck(event: GameEvent, player: Player): boolean {
		const normal = lib.skill.xxtp_rules.xxtpAI.drawValue(player, player, Math.max(0, event.num));
		const flexibility = lib.skill.xxtp_rules.xxtpAI.drawValue(player, player, 2) + 0.45;
		const support = Math.max(0, ...game.filterPlayer(target => target !== player).map(target => lib.skill.xxtp_rules.xxtpAI.lidianRelation(player, target))) * 0.1;
		return flexibility + support >= normal;
	},
	permutations(cards: Card[]): Card[][] {
		return cards.length ? cards.flatMap((card, index) => lib.skill.xxtp_rules.xxtpAI.permutations(cards.filter((_, current) => current !== index)).map(rest => [card, ...rest])) : [[]];
	},
	xunxunMove(list: any[], player: Player): Card[][] {
		const cards: Card[] = list[0][1].slice();
		const event = get.event();
		const end = event.xxtp_xunxun_end === true;
		const delayAllowed = !end && lib.skill.xxtp_rules.xunxunWindowOpen(event, player) && !player.skipList?.includes("phaseJieshu");
		const hand = player.countCards("h");
		const safety = player.hp <= 1 ? 0.3 : player.hp <= 2 ? 0.65 : 0.9;
		let best = -Infinity;
		let plan: Card[][] = [cards, []];
		// 四张时只有11种获得集合；最多24种置底顺序，不进行未来牌堆搜索。
		const gains: Card[][] = [[], ...cards.map(card => [card]), ...cards.flatMap((card, index) => cards.slice(index + 1).map(other => [card, other]))];
		for (const gain of gains) {
			const remaining = cards.filter(card => !gain.includes(card));
			for (const bottom of lib.skill.xxtp_rules.xxtpAI.permutations(remaining)) {
				// cardsGotoPile 按顺序追加，实际底摸从右端开始。
				const known = bottom.slice().reverse();
				let score = gain.reduce((sum, card) => sum + lib.skill.xxtp_rules.xxtpAI.lidianCardValue(card, player), 0);
				if (!end) {
					score -= Math.max(0, hand + gain.length - Math.max(2, player.hp) - 1) * 0.35;
				}
				const support = Math.max(0, ...game.filterPlayer(target => target !== player).map(target => lib.skill.xxtp_rules.xxtpAI.lidianBottomValue(player, target, known)));
				if (!gain.length && delayAllowed) {
					const active = Math.max(0, ...game.filterPlayer(target => target !== player).map(target => lib.skill.xxtp_rules.xxtpAI.wangxiPlan(player, target, true, known).value));
					const immediateNeed = cards.some(card => ["tao", "shan"].includes(get.name(card, player) || "")) && player.hp <= 2 && hand <= 2 ? 1.5 : 0;
					score += safety * Math.max(lib.skill.xxtp_rules.xxtpAI.xunxunReselectValue(player), active) - 0.3 - immediateNeed;
				} else {
					// 立即取牌后只为真实伤害可能兑现的控底保留小幅期望，不预支一次主动忘隙。
					score += support * (end ? 0.03 : 0.08);
				}
				if (score > best) {
					best = score;
					plan = [bottom, gain];
				}
			}
		}
		return plan;
	},
	ganglieChoice(player: Player, source: Player, controls: string[]): string {
		if (!player || !source || !source.isIn()) {
			return "cancel2";
		}
		// 公开关系接近中立并不等于友军：隐藏身份的默认先验常略偏正，若要求严格正分就会反复放弃刚烈。
		// 只有关系已达到明确友方才保留放弃；明确敌方、未知或轻度倾向者均至少选择一个合法效果。
		const relation = lib.skill.xxtp_rules.xxtpAI.relation(player, source);
		if (player === source || relation >= 0.45) {
			return "cancel2";
		}
		const options = controls.filter(control => control !== "cancel2");
		if (!options.length) {
			return "cancel2";
		}
		const scores = options.map(control => (control === "造成伤害" ? lib.skill.xxtp_rules.xxtpAI.damageActionValue(player, source, player) : control === "弃置牌" ? lib.skill.xxtp_rules.xxtpAI.discardValue(player, source) : 0));
		const best = lib.skill.xxtp_rules.xxtpAI.bestIndex(scores);
		if (Math.max(...scores) > 0) {
			return options[best];
		}
		// 关系略偏正时原评分只是整体为负，仍按伤害/拆牌的绝对规模比较，避免把未明敌人当成友军取消。
		const magnitudes = scores.map(score => (Number.isFinite(score) ? Math.abs(score) : 0));
		const fallback = lib.skill.xxtp_rules.xxtpAI.bestIndex(magnitudes);
		return magnitudes[fallback] > 0 ? options[fallback] : options.includes("造成伤害") ? "造成伤害" : options[0];
	},
	giveCardScore(card: Card, player: Player): number {
		const selected = ui.selected.cards;
		// 不倾倒关键防御；多牌选择每次重新扣除已选数量。
		const surplus = player.countCards("h") - selected.length > Math.max(2, player.hp);
		return (surplus ? 6 : 3.5) - lib.skill.xxtp_rules.xxtpAI.cardCost(card, player);
	},
	guardCheck(event: GameEvent, player: Player): boolean {
		const target = event.player;
		if (event.num <= 1 || target === player || lib.skill.xxtp_rules.xxtpAI.relation(player, target) <= 0) {
			return false;
		}
		const needed = Math.max(0, event.num - (player.hujia || 0)) - player.hp + 1;
		if (needed > 0 && player.getCards("h").filter(card => ["tao", "jiu"].includes(get.name(card, player) || "") && lib.filter.cardSavable(card, player, player)).length < needed) {
			return false;
		}
		const original = lib.skill.xxtp_rules.xxtpAI.damageValue(player, target, event.source, event.num, event.nature);
		const replacing = lib.skill.xxtp_rules.xxtpAI.damageValue(player, player, event.source, event.num, event.nature);
		return replacing - original > 0.5;
	},
	/** 裸衣按候选弃牌的后置手装数量估价；暗手牌只枚举“手牌减一”这一类型。 */
	luoyiScore(player: Player, target: Player, victim: Player, card?: Card): number {
		const event = get.event().getParent("xxtp_luoyi", true)?.getTrigger();
		const position = card ? get.position(card) : "h";
		const hand = player.countCards("h") - (victim === player && position === "h" ? 1 : 0) < target.countCards("h") - (victim === target && position === "h" ? 1 : 0);
		const equip = player.countCards("e") - (victim === player && position === "e" ? 1 : 0) < target.countCards("e") - (victim === target && position === "e" ? 1 : 0);
		const cost = victim === player && card ? -lib.skill.xxtp_rules.xxtpAI.cardCost(card, player) / 5 : lib.skill.xxtp_rules.xxtpAI.discardValue(player, victim);
		const ownSha = lib.skill.xxtp_rules.xxtpAI.shaCount(player, player);
		const enemySha = lib.skill.xxtp_rules.xxtpAI.shaCount(player, target);
		const duel = event?.card?.name === "juedou";
		const hit = hand && equip ? 1 : duel ? lib.skill.xxtp_rules.xxtpAI.clamp(0.5 + (ownSha - enemySha) * 0.2, 0.1, 0.9) : lib.skill.xxtp_rules.xxtpAI.clamp(1 - target.countCards("h") * 0.12, 0.25, 0.9);
		let value = cost;
		if (hand || equip) {
			value += hit * lib.skill.xxtp_rules.xxtpAI.damageValue(player, target, player);
			if (duel && !(hand && equip)) {
				value += (1 - hit) * lib.skill.xxtp_rules.xxtpAI.damageValue(player, player, target);
			}
			value += hit * lib.skill.xxtp_rules.xxtpAI.huaxiongDamagePressure(player, target, player);
		}
		if (hand && equip) {
			value += Math.max(0, lib.skill.xxtp_rules.xxtpAI.damageValue(player, target, player)) * 0.35;
		}
		return value;
	},
	luoyiVictim(player: Player, target: Player, victim: Player): number {
		const scores = victim
			.getCards(victim === player ? "he" : "e")
			.filter(card => lib.filter.canBeDiscarded(card, player, victim))
			.map(card => lib.skill.xxtp_rules.xxtpAI.luoyiScore(player, target, victim, card));
		if (victim !== player && victim.countCards("h")) {
			scores.push(lib.skill.xxtp_rules.xxtpAI.luoyiScore(player, target, victim));
		}
		return Math.max(-1, ...scores);
	},
	conversionCheck(card: Card, player: Player): number {
		if (get.event().name === "chooseToRespond" || get.event().type !== "phase") {
			return 12 - lib.skill.xxtp_rules.xxtpAI.cardCost(card, player);
		}
		return 6.5 - lib.skill.xxtp_rules.xxtpAI.cardCost(card, player) - lib.skill.xxtp_rules.xxtpAI.awakeningCost(card, player);
	},
	awakeningCost(card: Card, player: Player): number {
		if (player.hasSkill("xxtp_yijue") && get.color(card, player) === "black") {
			const phase = get.event().getParent("phaseUse", true);
			if (!phase) {
				return 0;
			}
			const used = player.getHistory("useCard", event => event.getParent("phaseUse") === phase && event.card.name === "sha" && get.color(event.card) === "black").length;
			const source = Array.isArray((card as any).cards) && (card as any).cards.length ? (card as any).cards : [card];
			const sha = get.autoViewAs({ name: "sha", color: get.color(card, player), suit: get.suit(card, player), cards: source }, undefined, player);
			const urgent = game.hasPlayer(target => lib.skill.xxtp_rules.xxtpAI.relation(player, target) < -0.4 && target.hp <= 2 && player.canUse(sha, target));
			// 第二黑的长期成本；达到阈值后不再扣费，也不提前移除义绝。
			if (used === 1 && !urgent && player.hp > 2) {
				return 2;
			}
		}
		return 0;
	},
	drinkScore(player: Player): number {
		if (player.hasSkill("jiu") || player.countCards("h") < 2) {
			return 0;
		}
		const attack = Math.max(0, ...game.filterPlayer(target => target !== player && player.canUse({ name: "sha", isCard: true }, target)).map(target => lib.skill.xxtp_rules.xxtpAI.damageValue(player, target, player) + lib.skill.xxtp_rules.xxtpAI.huaxiongDamagePressure(player, target, player, 2)));
		const urgentOther = player.getCards("h").some(card => (get.name(card, player) === "tao" && player.isDamaged()) || ["guohe", "shunshou"].includes(get.name(card, player) || ""));
		return attack - (urgentOther ? 2 : 0.5);
	},
	AMBUSH_TARGET_SCALE: 3,
	AMBUSH_ALLY_HEAL_SCALE: 0.45,
	AMBUSH_HEAL_OPTION_CAP: 0.6,
	AMBUSH_LETHAL_DISCOUNT: 0.75,
	AMBUSH_WOUNDED_DISCOUNT: 0.9,
	/** 内奸只按公开身份与可见体力/手牌/装备评估阵营强弱，不用隐藏身份。 */
	neiPublicBalance(player: Player): number {
		let royal = 0;
		let rebel = 0;
		let known = 0;
		for (const current of game.filterPlayer()) {
			if (current === player) {
				continue;
			}
			const side = current === game.zhu || (current.identityShown && ["zhu", "zhong"].includes(current.identity)) ? 1 : current.identityShown && current.identity === "fan" ? -1 : 0;
			if (!side) {
				continue;
			}
			known++;
			const strength = Math.max(0, current.hp) + Math.min(6, current.countCards("h")) * 0.35 + Math.min(3, current.countCards("e")) * 0.4;
			if (side > 0) {
				royal += strength;
			} else {
				rebel += strength;
			}
		}
		const confidence = lib.skill.xxtp_rules.xxtpAI.clamp(0.3 + known * 0.14, 0.3, 1);
		return lib.skill.xxtp_rules.xxtpAI.clamp((royal - rebel) / 6, -0.8, 0.8) * confidence;
	},
	/**
	 * 潜袭部署与兑现共用的战略关系；内奸对主公按最新公开局势判断，
	 * 避免部署时压低主公、兑现时又按默认关系拒绝封锁。
	 */
	ambushRelation(player: Player, target: Player): number {
		if (player.identity === "nei" && target === game.zhu && game.players.length > 2) {
			const pressure = lib.skill.xxtp_rules.xxtpAI.neiPublicBalance(player);
			if (pressure > 0.05) {
				return -pressure;
			}
		}
		return lib.skill.xxtp_rules.xxtpAI.relation(player, target);
	},
	/**
	 * 潜袭目标价值；基础关系之外只使用公开手牌/装备数量、体力与公开身份。
	 * 对非己方且无明确收益的已受伤角色不再给出通用正分。
	 */
	ambushTargetValue(player: Player, target: Player): number {
		if (!player || !target || player === target || !target.isIn()) {
			return -1;
		}
		const response = 1.4 + Math.min(4, target.countCards("h")) * 0.2 + Math.min(2, target.countCards("e")) * 0.06;
		const wounded = target.isDamaged() ? 0.08 : 0;
		if (player.identity === "nei" && target === game.zhu && game.players.length > 2) {
			const pressure = lib.skill.xxtp_rules.xxtpAI.neiPublicBalance(player);
			if (pressure <= 0.05) {
				return -1;
			}
			return pressure * response + wounded;
		}
		const side = lib.skill.xxtp_rules.xxtpAI.ambushRelation(player, target);
		const enemy = -side;
		if (enemy > 0) {
			return enemy * response + wounded;
		}
		// 仅明确友方且已受伤时保留潜在回血联动价值；一般友方/身份不明目标不布伏。
		return side > 0.25 && target.isDamaged() ? side * lib.skill.xxtp_rules.xxtpAI.AMBUSH_ALLY_HEAL_SCALE : -1;
	},
	/** 兼容旧调用名称；新决策统一通过 ambushPlanValue 使用同一套评分。 */
	ambushTarget(player: Player, target: Player): number {
		return lib.skill.xxtp_rules.xxtpAI.ambushTargetValue(player, target);
	},
	/**
	 * 埋牌的实际承诺成本：埋下的牌进入专用区，不按“可回收原牌”折价。
	 * 自身关键桃闪、较低血线及第二张牌导致的空手风险会提高承诺成本。
	 */
	ambushCardCommitment(player: Player, card: Card, target?: Player): number {
		if (!player || !card) {
			return -1;
		}
		let cost = lib.skill.xxtp_rules.xxtpAI.cardCost(card, player);
		const name = get.name(card, player);
		const remaining = Math.max(0, player.countCards("h") - 1);
		const savers = player.getCards("h").filter(current => ["tao", "shan"].includes(get.name(current, player) || "")).length;
		if ((name === "tao" || name === "shan") && player.hp <= 2 && savers <= 1) {
			cost += 2;
		} else if (name === "wuxie" && remaining <= 1 && lib.skill.xxtp_rules.xxtpAI.ambushRelation(player, target || player) < -0.3) {
			cost += 0.8;
		}
		if (remaining <= 1) {
			cost += 1.4;
		} else if (remaining <= 2 && player.hp <= 2) {
			cost += 0.5;
		}
		return cost;
	},
	/**
	 * 联合比较本张牌与目标的期望收益和承诺成本；每次选择后牌与手牌量都会变化，
	 * 因此第二张牌会按第一张已投入后的剩余资源重新计算边际收益。
	 */
	ambushPlanValue(player: Player, target: Player, card: Card, state: AmbushPlanState = {}): number {
		if (!player || !target || !card || !target.isIn() || target === player) {
			return 0;
		}
		const value = lib.skill.xxtp_rules.xxtpAI.ambushTargetValue(player, target);
		if (value <= 0) {
			return value;
		}
		const risk = target.hp <= 1 ? lib.skill.xxtp_rules.xxtpAI.AMBUSH_LETHAL_DISCOUNT : target.hp <= 2 ? lib.skill.xxtp_rules.xxtpAI.AMBUSH_WOUNDED_DISCOUNT : 1;
		let plan = value * lib.skill.xxtp_rules.xxtpAI.AMBUSH_TARGET_SCALE * risk;
		// 回血会消耗标记；只计入一次有界摸牌补偿，不把必然回血或同回合摸两张当作已知结果。
		if (target.isDamaged()) {
			const ally = lib.skill.xxtp_rules.xxtpAI.ambushRelation(player, target) > 0.25;
			plan += Math.min(lib.skill.xxtp_rules.xxtpAI.AMBUSH_HEAL_OPTION_CAP, lib.skill.xxtp_rules.xxtpAI.drawValue(player, player, 1) * 0.3) * (ally ? 0.5 : 1);
		}
		plan -= lib.skill.xxtp_rules.xxtpAI.ambushCardCommitment(player, card, target);
		if ((state.placed ?? 0) > 0 && player.countCards("h") <= 2) {
			plan -= 0.2;
		}
		return plan;
	},
	ambushCheck(event: GameEvent, player: Player): boolean {
		const entry = lib.skill.xxtp_rules.ambushes.get(event.player);
		if (!entry || entry.owner !== player) {
			return false;
		}
		const color = lib.skill.xxtp_rules.xxtpAI.ambushMemory.get(entry);
		const same = color ? (color === get.color(event.card, event.player) ? 1 : 0) : 0.5;
		const target = event.player;
		const side = lib.skill.xxtp_rules.xxtpAI.ambushRelation(player, target);
		let cancel = 0;
		if (["shan", "sha"].includes(event.card.name) && event.name === "respond") {
			cancel = -side * (target.hp <= 1 ? 7 : 2);
		} else if (event.card.name === "tao") {
			cancel = -(event.targets || [target]).reduce((sum, current) => sum + lib.skill.xxtp_rules.xxtpAI.ambushRelation(player, current) * (current.hp <= 0 ? 9 : 2), 0);
		} else if (event.card.name === "shan") {
			cancel = -side * (target.hp <= 1 ? 7 : 2);
		} else if (event.card.name === "wuxie") {
			// 无懈链方向依赖上层 state，而不从暗牌或真实身份推断。
			const parent = event.getParent("wuxie");
			const defended = parent?.source;
			cancel = defended ? -lib.skill.xxtp_rules.xxtpAI.ambushRelation(player, defended) * (parent.state === false ? -1 : 1) * 2 : -side;
		} else {
			cancel = (event.targets || []).reduce((sum, current) => sum - lib.skill.xxtp_rules.xxtpAI.damageValue(player, current, target), 0);
		}
		const recycle = (event.cards || []).reduce((sum, card) => sum + lib.skill.xxtp_rules.xxtpAI.cardCost(card, player) / 5, 0);
		// 强敌对目标才值得保留；仅小幅负关系应与部署时的新权重一致，避免永远不兑现。
		const keep = side < -0.4 ? 1.1 : 0.5;
		return same * (cancel - side * 0.6) + (1 - same) * recycle > keep;
	},
	ambushHeal(event: GameEvent, player: Player, ownTurn = _status.currentPhase === player): boolean {
		const target = event.player;
		if (!target.isIn()) {
			return false;
		}
		// 回合外只收回一张投入的资源；是否兑现应与保留伏牌的后续控制价值比较。
		const gain = lib.skill.xxtp_rules.xxtpAI.drawValue(player, player, ownTurn ? 2 : 1);
		const side = lib.skill.xxtp_rules.xxtpAI.ambushRelation(player, target);
		let keep = 1 + Math.min(4, target.countCards("h")) * 0.12;
		if (side < -0.4) {
			keep += 0.4;
			if (target.countCards("h") >= 3) {
				keep += 0.35;
			}
			if (target.isPhaseUsing?.()) {
				keep += 0.35;
			}
			// 即将死亡或后续响应机会很少时，及时兑现而非继续保留。
			if (target.hp <= 1) {
				keep = Math.min(keep, 0.85);
			}
		} else if (side > 0.4) {
			keep = Math.min(keep, ownTurn ? 1.4 : 1.8);
		}
		return gain > keep;
	},
	/** 两种模式和有序目标对一次枚举，在摸牌前锁定。 */
	yinghunPlan(player: Player, x: number): YinghunPlan {
		let best: YinghunPlan = { mode: 0, draw: player, discard: player, score: -Infinity };
		for (const draw of game.filterPlayer()) {
			for (const discard of game.filterPlayer()) {
				const count = Math.max(0, x - (draw === discard ? 0 : 1));
				for (let mode = 0; mode < 2; mode++) {
					const gain = mode === 0 ? count : 1;
					const loss = mode === 0 ? 1 : count;
					const score = lib.skill.xxtp_rules.xxtpAI.drawValue(player, draw, gain) + lib.skill.xxtp_rules.xxtpAI.discardValue(player, discard, loss, draw === discard ? gain : 0);
					if (score > best.score) {
						best = { mode, draw, discard, score };
					}
				}
			}
		}
		return best;
	},
	giftScore(player: Player, target: Player, card: Card, event: GameEvent): number {
		if (!lib.skill.xxtp_rules.tianxiangGiving(player)) {
			return -Infinity;
		}
		const registered = lib.skill.xxtp_rules.tianxiangPending(target, lib.skill.xxtp_rules.phaseOf(event));
		const value = lib.skill.xxtp_rules.xxtpAI.cardCost(card, target) / 5;
		let score = lib.skill.xxtp_rules.xxtpAI.relation(player, target) * value + (registered ? 0 : lib.skill.xxtp_rules.xxtpAI.loseHpValue(player, target)) * 0.85;
		if (!player.awakenedSkills.includes("xxtp_piaoling") && player.hasSkill("xxtp_piaoling")) {
			const unseen = game.filterPlayer(current => current !== player && !lib.skill.xxtp_rules.tianxiangHistory(player).includes(lib.skill.xxtp_rules.tianxiangRecipientId(current)));
			// 只惩罚首次覆盖；补偿会抵消部分机会成本，但不把延迟觉醒当作纯收益。
			if (unseen.includes(target)) {
				const natural = unseen.filter(current => current.hp <= 1).length * 0.15;
				score -= (unseen.length === 1 ? lib.skill.xxtp_rules.xxtpAI.piaolingAwakeningCost(player) : 0.25 / unseen.length) * (1 - Math.min(0.5, natural));
			}
		}
		return score;
	},
	piaolingScores(player: Player) {
		const cards = player.getCards("he");
		const hearts = cards.filter(card => card.suit === "heart").length;
		const spades = cards.filter(card => card.suit === "spade").length;
		const enemies = game.filterPlayer(target => lib.skill.xxtp_rules.xxtpAI.relation(player, target) < -0.3);
		const pressure = enemies.reduce((sum, target) => sum + (target.canUse({ name: "sha", isCard: true }, player, false) ? 0.6 + Math.min(4, target.countCards("h")) * 0.12 : 0.2), 0);
		const friendlyOutput = game.filterPlayer(target => target !== player && lib.skill.xxtp_rules.xxtpAI.relation(player, target) > 0.3).reduce((sum, target) => sum + Math.min(4, target.countCards("h")) * 0.2, 0);
		const defense = pressure * (player.hp <= 2 ? 1.6 : 0.8) + spades * 0.55 + (player === game.zhu ? 0.8 : 0) + (player.getCards("j").some(card => card.name === "shandian") ? 0.8 : 0);
		const offense = enemies.reduce((sum, target) => sum + (target.hp <= 1 ? 2.5 : target.hp === 2 ? 1.3 : 0.5), 0) * lib.skill.xxtp_rules.xxtpAI.clamp((hearts + 1) / 2, 0.5, 1.5);
		return { defense, offense, friendlyOutput };
	},
	/** 比较失去赠牌输出与失去黑桃转红桃，不假设红颜恒定提供双倍材料。 */
	piaolingChoice(player: Player): number {
		const { defense, offense, friendlyOutput } = lib.skill.xxtp_rules.xxtpAI.piaolingScores(player);
		return offense - friendlyOutput > defense ? 1 : 0;
	},
	/** 抵消觉醒上限与即时资源补偿后的机会成本，单位为一次首次赠牌的评分额度。 */
	piaolingAwakeningCost(player: Player): number {
		const { defense, offense, friendlyOutput } = lib.skill.xxtp_rules.xxtpAI.piaolingScores(player);
		const loss = Math.min(defense, Math.max(0, offense - friendlyOutput));
		const reward = Math.max(player.isDamaged() ? -lib.skill.xxtp_rules.xxtpAI.loseHpValue(player, player, 1) : 0, lib.skill.xxtp_rules.xxtpAI.drawValue(player, player, 2));
		return lib.skill.xxtp_rules.xxtpAI.clamp(0.25 + Math.max(0, loss - reward - 0.4) * 0.12, 0.25, 1.1);
	},
	/** 飘零奖励选择：0回复，1摸牌；只在增上限完成后评估，不读取未来牌。 */
	piaolingReward(player: Player): number {
		if (!player.isIn() || !player.isDamaged() || player.maxHp - player.hp <= 0) {
			return 1;
		}
		const pressure = game.filterPlayer(target => lib.skill.xxtp_rules.xxtpAI.relation(player, target) < -0.3).reduce((sum, target) => sum + (target.canUse({ name: "sha", isCard: true }, player, false) ? 0.6 + Math.min(4, target.countCards("h")) * 0.12 : 0.2), 0);
		const recover = -lib.skill.xxtp_rules.xxtpAI.loseHpValue(player, player, 1) + pressure * (player.hp <= 2 ? 0.45 : 0.12);
		const draw = lib.skill.xxtp_rules.xxtpAI.drawValue(player, player, 2);
		return recover > draw ? 0 : 1;
	},
	/** 陈董选弃的资源损失；只接受本人牌、公开装备或明置手牌。 */
	duanxieKnownCost(card: Card, target: Player): number {
		let value = lib.skill.xxtp_rules.xxtpAI.cardCost(card, target) / 5;
		const name = get.name(card, target);
		if (get.position(card) === "h" && ["tao", "shan", "jiu"].includes(name ?? "") && target.hp <= 2) {
			value += target.countCards("h") <= 2 ? 0.8 : 0.3;
		}
		if (get.position(card) === "e") {
			// 装备的在场价值不同于一张随机手牌；不调用会间接使用隐藏身份的 get.effect。
			if (name === "zhuge" && target.countCards("h") >= 3) {
				value += 0.8;
			}
			if (get.subtype(card, target) === "equip2" && target.hp <= 2) {
				value += 0.5;
			}
			if (name === "baiyin" && target.isDamaged()) {
				value -= target.hp <= 2 ? 1.2 : 0.7;
			}
		}
		return value;
	},
	duanxieUnknownCost(target: Player): number {
		return (target.countCards("h") <= 1 ? 1.05 : 0.8) + (target.hp <= 2 && target.countCards("h") <= 2 ? 0.25 : 0);
	},
	/** 与实际弃牌按钮共用估值；隐藏按钮只按期望计价，不读取其 link 的牌面。 */
	duanxieCardScore(player: Player, target: Player, card: Card, hidden = false): number {
		const cost = hidden ? lib.skill.xxtp_rules.xxtpAI.duanxieUnknownCost(target) : lib.skill.xxtp_rules.xxtpAI.duanxieKnownCost(card, target);
		return -lib.skill.xxtp_rules.xxtpAI.relation(player, target) * cost;
	},
	/** 预计由陈董选弃一张的最佳团队收益；空牌、禁弃角色为零。 */
	duanxieTargetValue(player: Player, target: Player): number {
		if (!target.isIn() || !target.countDiscardableCards(player, "he")) {
			return 0;
		}
		if (target === player) {
			return Math.max(...target.getDiscardableCards(player, "he").map(card => lib.skill.xxtp_rules.xxtpAI.duanxieCardScore(player, target, card)));
		}
		const scores = target.getDiscardableCards(player, "e").map(card => lib.skill.xxtp_rules.xxtpAI.duanxieCardScore(player, target, card));
		const shown = target.getDiscardableCards(player, "h", card => get.is.shownCard(card));
		scores.push(...shown.map(card => lib.skill.xxtp_rules.xxtpAI.duanxieCardScore(player, target, card)));
		if (target.countDiscardableCards(player, "h") > shown.length) {
			scores.push(-lib.skill.xxtp_rules.xxtpAI.relation(player, target) * lib.skill.xxtp_rules.xxtpAI.duanxieUnknownCost(target));
		}
		return scores.length ? Math.max(...scores) : 0;
	},
	/** 结束阶段只读取当前状态，不缓存奋命时的预测。 */
	duanxieValue(player: Player, linked = game.filterPlayer(target => target.isLinked())): number {
		return linked.reduce((sum, target) => sum + lib.skill.xxtp_rules.xxtpAI.duanxieTargetValue(player, target), 0);
	},
	chenwuSide(player: Player, target: Player): -1 | 0 | 1 {
		if (target === player) {
			return 1;
		}
		const relation = lib.skill.xxtp_rules.xxtpAI.relation(player, target);
		return relation < -0.2 ? -1 : relation > 0.2 ? 1 : 0;
	},
	/** 只统计当前存活、连环且此刻确实至少有一张可弃牌的双方人数；未知不计入敌方。 */
	duanxieCounts(player: Player, linked = game.filterPlayer(target => target.isLinked())) {
		let enemy = 0;
		let friendly = 0;
		let unknown = 0;
		for (const target of linked) {
			if (!target?.isIn() || !target.countDiscardableCards(player, "he")) {
				continue;
			}
			const side = lib.skill.xxtp_rules.xxtpAI.chenwuSide(player, target);
			if (side < 0) {
				enemy++;
			} else if (side > 0) {
				friendly++;
			} else {
				unknown++;
			}
		}
		return { enemy, friendly, unknown };
	},
	duanxieMustUse(player: Player, linked = game.filterPlayer(target => target.isLinked())): boolean {
		const counts = lib.skill.xxtp_rules.xxtpAI.duanxieCounts(player, linked);
		return counts.enemy > counts.friendly;
	},
	/** 非强制局面沿用净收益门槛；强制人数差在调用前独立判断。 */
	duanxieWorthwhile(value: number): boolean {
		return value > 0.2;
	},
	/** 纯集合转换：铁索切换目标；仅奋命在本人未被指定时附带 link(true)，实体牌不附带。 */
	fenmingLinked(player: Player, targets: Player[], linked: Player[], selfLink = true): Player[] {
		const after = new Set(linked);
		for (const target of targets) {
			if (after.has(target)) {
				after.delete(target);
			} else {
				after.add(target);
			}
		}
		if (selfLink && !targets.includes(player)) {
			after.add(player);
		}
		return [...after];
	},
	fenmingSideCounts(player: Player, linked: Player[]) {
		let enemy = 0;
		let friendly = 0;
		for (const target of linked) {
			if (!target?.isIn()) {
				continue;
			}
			const side = lib.skill.xxtp_rules.xxtpAI.chenwuSide(player, target);
			if (side < 0) {
				enemy++;
			} else if (side > 0) {
				friendly++;
			}
		}
		return { enemy, friendly };
	},
	/** 新补丁的可用目标：增加未连环敌人，或在保留敌方连环时解除己方不利连环。 */
	fenmingUseful(player: Player, before: Player[], after: Player[]): boolean {
		const previous = lib.skill.xxtp_rules.xxtpAI.fenmingSideCounts(player, before);
		const next = lib.skill.xxtp_rules.xxtpAI.fenmingSideCounts(player, after);
		const enemyGain = next.enemy - previous.enemy;
		const friendlyGain = next.friendly - previous.friendly;
		if (enemyGain > 0 && friendlyGain <= enemyGain) {
			return true;
		}
		// 已有敌方连环值得兑现时，解除自己或友方连环才是改善断绁战线；空场自解不满足强制条件。
		return next.enemy > 0 && next.enemy >= previous.enemy && friendlyGain < 0;
	},
	/** 仅估算本人可执行的属性攻击及公开的低权重传导暴露，不窥探对手属性牌。 */
	fenmingTactics(player: Player, linked: Player[]): number {
		if (linked.length < 2) {
			return 0;
		}
		let attack = 0;
		for (const card of player.getCards("h")) {
			const name = get.name(card, player);
			const nature = name === "huogong" ? "fire" : name === "sha" ? get.nature(card, player) : undefined;
			if (!nature) {
				continue;
			}
			for (const target of linked) {
				if (!player.canUse(card, target, undefined, true)) {
					continue;
				}
				const direct = lib.skill.xxtp_rules.xxtpAI.damageValue(player, target, player, 1, nature, false);
				const spread = linked.filter(current => current !== target).reduce((sum, current) => sum + lib.skill.xxtp_rules.xxtpAI.damageValue(player, current, player, 1, nature, false), 0);
				// 只奖励相对于本来可进行的单体攻击的增量；火攻还需支付牌且未必命中。
				const probability = name === "huogong" ? 0.25 : 0.55;
				attack = Math.max(attack, (Math.max(0, direct + spread) - Math.max(0, direct)) * probability);
			}
		}
		const pressure = game.filterPlayer(target => lib.skill.xxtp_rules.xxtpAI.relation(player, target) < -0.3 && target.countCards("h") > 0).length;
		const exposure = linked.reduce((sum, target) => sum + Math.max(0, lib.skill.xxtp_rules.xxtpAI.relation(player, target)) * (target.hp <= 1 ? 1.5 : target.hp <= 2 ? 0.8 : 0.35), 0);
		return attack - exposure * Math.min(0.25, pressure * 0.06);
	},
	fenmingEvaluation(player: Player, linked: Player[]): FenmingEvaluation {
		const discard = player.hasSkill("xxtp_duanxie") ? lib.skill.xxtp_rules.xxtpAI.duanxieValue(player, linked) : 0;
		const tactics = lib.skill.xxtp_rules.xxtpAI.fenmingTactics(player, linked);
		// 结束阶段未必能兑现；基线与候选同样折扣，不能把已有的免费拆牌重复算给奋命。
		const resource = lib.skill.xxtp_rules.xxtpAI.duanxieWorthwhile(discard) ? discard : 0;
		const risk = resource * (player.hp <= 1 ? 0.4 : player.hp === 2 ? 0.22 : 0.12);
		return { linked, discard, tactics, risk, value: resource + tactics - risk };
	},
	fenmingValue(player: Player): number {
		const plan = lib.skill.xxtp_rules.xxtpAI.fenmingPlan(player);
		return plan.targets.length ? Math.max(0.2, plan.score) : 0;
	},
	/** 比较完整连环局面与不发动基线；selfLink 仅对应奋命附带自身连环，实体铁索单独传 false。 */
	fenmingPlan(player: Player, diagnose?: (baseline: FenmingDiagnostic, candidates: FenmingDiagnostic[], chosen: string[]) => void, selfLink = true): { targets: Player[]; score: number } {
		const card = { name: "tiesuo", isCard: true };
		const info = get.info(card);
		if (!player || !info || !player.isIn() || !player.hasUseTarget(card)) {
			return { targets: [], score: 0 };
		}
		const select = get.select(typeof info.selectTarget === "function" ? info.selectTarget(card as Card, player) : info.selectTarget);
		const range: [number, number] = [select[0], select[1]];
		game.checkMod(card, player, range, "selectTarget", player);
		const legal = game.filterPlayer(target => player.canUse(card, target, undefined, true));
		const baseline = lib.skill.xxtp_rules.xxtpAI.fenmingEvaluation(
			player,
			game.filterPlayer(target => target.isLinked())
		);
		const baselineCounts = lib.skill.xxtp_rules.xxtpAI.fenmingSideCounts(player, baseline.linked);
		const rows: FenmingDiagnostic[] = [];
		const describe = (targets: Player[], evaluation: FenmingEvaluation, score: number): FenmingDiagnostic => ({ targets: targets.map(target => target.playerid ?? ""), linked: evaluation.linked.map(target => target.playerid ?? ""), discard: evaluation.discard, tactics: evaluation.tactics, risk: evaluation.risk, score });
		let best = { targets: [] as Player[], score: 0 };
		let bestRank = -Infinity;
		const visit = (start: number, targets: Player[]) => {
			if (targets.length >= Math.max(1, range[0]) && (range[1] >= 0 || targets.length === legal.length)) {
				const linked = lib.skill.xxtp_rules.xxtpAI.fenmingLinked(player, targets, baseline.linked, selfLink);
				const evaluation = lib.skill.xxtp_rules.xxtpAI.fenmingEvaluation(player, linked);
				const score = evaluation.value - baseline.value - 0.12;
				const counts = lib.skill.xxtp_rules.xxtpAI.fenmingSideCounts(player, linked);
				const enemyGain = counts.enemy - baselineCounts.enemy;
				const friendlyGain = counts.friendly - baselineCounts.friendly;
				const useful = lib.skill.xxtp_rules.xxtpAI.fenmingUseful(player, baseline.linked, linked);
				const rank = score + enemyGain * 0.45 - Math.max(0, friendlyGain) * 0.15;
				if (diagnose) {
					rows.push(describe(targets, evaluation, score));
				}
				if (useful && (rank > bestRank + 0.001 || (Math.abs(rank - bestRank) <= 0.001 && targets.length < best.targets.length))) {
					bestRank = rank;
					best = { targets: targets.slice(), score: rank };
				}
			}
			if (targets.length >= (range[1] < 0 ? legal.length : range[1])) {
				return;
			}
			for (let i = start; i < legal.length; i++) {
				visit(i + 1, [...targets, legal[i]]);
			}
		};
		visit(0, []);
		diagnose?.(
			describe([], baseline, 0),
			rows,
			best.targets.map(target => target.playerid ?? "")
		);
		return best;
	},
	/** 实体铁索不附带奋命的自身连环，按实际目标翻转独立规划。 */
	tiesuoPlan(player: Player): { targets: Player[]; score: number } {
		return lib.skill.xxtp_rules.xxtpAI.fenmingPlan(player, undefined, false);
	},
	/** 有可用织链／解链目标即优先使用，不再因无属性伤害或自身风险跳过。 */
	fenmingOrder(player: Player): number {
		return lib.skill.xxtp_rules.xxtpAI.fenmingPlan(player).targets.length ? 8.6 : 0;
	},
	shizhanValue(player: Player, target: Player): number {
		const own = lib.skill.xxtp_rules.xxtpAI.shaCount(player, player);
		const other = lib.skill.xxtp_rules.xxtpAI.shaCount(player, target);
		// 华雄先响应；允许接受一次有利的伤害，而不虚构必胜决斗。
		const win = own > 0 ? lib.skill.xxtp_rules.xxtpAI.clamp(0.4 + (own - other) * 0.2, 0.05, 0.9) : 0;
		return win * lib.skill.xxtp_rules.xxtpAI.damageActionValue(player, target, player) + (1 - win) * lib.skill.xxtp_rules.xxtpAI.damageValue(player, player, target) - Math.min(own, other + 1) * 0.45;
	},
	levyCheck(event: GameEvent, player: Player): boolean {
		const g = lib.skill.xxtp_rules.grainCount(player);
		const f = new Set(game.filterPlayer().map(current => current.group)).size;
		const denial = event.numFixed || event.player.hasSkill("xxtp_xunxun") ? 0.2 : 1;
		let score = -lib.skill.xxtp_rules.xxtpAI.relation(player, event.player) * denial + (g < 2 ? 0.7 : 0.15);
		if (g === f) {
			score += player.hp <= 2 ? 1.5 : player.countCards("h") >= 4 ? -1.3 : -0.3;
		}
		if (player.hp <= 1 && g <= f - 1) {
			score -= 0.7;
		}
		return score > 0;
	},
	limitedValue(target: Player, id: string, observer: Player = target): number {
		if (id === "xxtp_xiongsuan") {
			const capacity = lib.skill.xxtp_rules.xxtpAI.clamp((target.hp + 2 - target.countCards("h")) / 3, 0.15, 1);
			return (target.hp >= 3 ? 4.8 : target.hp === 2 ? 2 : 0.3) * capacity;
		}
		if (id === "xxtp_langxi") {
			return Math.max(1.2, ...game.filterPlayer(current => current !== target).map(current => lib.skill.xxtp_rules.xxtpAI.damageValue(observer, current, target, 2) * lib.skill.xxtp_rules.xxtpAI.relation(observer, target) * 0.65));
		}
		return id.startsWith("xxtp_luanwu") || id === "luanwu" || id === "reluanwu" ? 3 : 1.8;
	},
	deferredChoice(player: Player, target: Player, skills: string[]): string | undefined {
		if (!skills.length) {
			return;
		}
		const scores = skills.map(id => lib.skill.xxtp_rules.xxtpAI.relation(player, target) * lib.skill.xxtp_rules.xxtpAI.limitedValue(target, id, player));
		const best = lib.skill.xxtp_rules.xxtpAI.bestIndex(scores);
		return scores[best] >= lib.skill.xxtp_rules.xxtpAI.relation(player, target) * 3 ? skills[best] : undefined;
	},
	/** 合法可见信息下的保守死亡概率近似：进濒死不等于已击杀，不看他人暗牌。 */
	deathEstimate(observer: Player, target: Player, count = 1): number {
		const actual = Math.max(0, count - (target.hujia || 0));
		if (actual < target.hp || actual === 0) {
			return 0;
		}
		let survive = 0;
		if (target === observer) {
			const needed = actual - target.hp + 1;
			const rescue = target.getCards("h").filter(card => ["tao", "jiu"].includes(get.name(card, target) || "") && lib.filter.cardSavable(card, target, target)).length;
			if (rescue >= needed) {
				return 0;
			}
		} else {
			survive = 1 - Math.pow(0.85, target.countCards("h"));
		}
		for (const other of game.filterPlayer(current => current !== target)) {
			const sympathy = lib.skill.xxtp_rules.xxtpAI.relation(observer, other) * lib.skill.xxtp_rules.xxtpAI.relation(observer, target);
			// 阵营不明时仍保留救援可能；自己的救援牌只有本人决策时才可读取。
			const willing = sympathy > 0.15 || (target === game.zhu && Math.abs(lib.skill.xxtp_rules.xxtpAI.relation(observer, other)) < 0.3) ? 0.8 : sympathy < -0.3 ? 0.1 : 0.45;
			const chance = other === observer ? (other.getCards("h").some(card => get.name(card, other) === "tao" && lib.filter.cardSavable(card, other, target)) ? willing : 0) : (1 - Math.pow(0.92, other.countCards("h"))) * willing;
			survive = 1 - (1 - survive) * (1 - chance);
		}
		// 公开防伤、代伤、锁血/濒死能力不能按“1血必死”处理。未知组合仍只是近似。
		if (lib.skill.xxtp_rules.xxtpAI.tianxiangProtection(observer, target)) {
			survive = Math.max(survive, 0.65);
		}
		const safeguards = ["buqu", "oldbuqu", "rebuqu", "niepan", "sbuqu", "fuli"];
		if (safeguards.some(id => target.hasSkill(id))) {
			survive = Math.max(survive, 0.85);
		}
		if (actual > 1 && game.hasPlayer(current => current !== target && current.hasSkill("xxtp_qingjian") && lib.skill.xxtp_rules.xxtpAI.relation(observer, current) * lib.skill.xxtp_rules.xxtpAI.relation(observer, target) > 0.15 && current.hp > actual)) {
			survive = Math.max(survive, 0.75);
		}
		return lib.skill.xxtp_rules.xxtpAI.clamp(1 - survive, 0, 1);
	},
	/** 狼袭保留机会成本，但不强制留到残局；警惕卖血和未消耗的觉醒/救命能力。 */
	langxiValue(player: Player, target: Player): number {
		const kill = lib.skill.xxtp_rules.xxtpAI.deathEstimate(player, target, 2);
		const awakening = target.getSkills(null, false, false).some(id => lib.skill[id]?.juexingji && !target.awakenedSkills.includes(id));
		const counter = lib.skill.xxtp_rules.xxtpAI.relation(player, target) < 0 && awakening && target.hp > 2 ? 0.7 : 0;
		return lib.skill.xxtp_rules.xxtpAI.damageActionValue(player, target, player, 2) * (target.hp <= 2 ? 0.25 + 0.75 * kill : 1) - counter - 1.8;
	},
	/** 凶算先比较保留、长期资源与死亡/存活两路径；摸牌后仍重新选择具体分支。 */
	xiongsuanValue(player: Player, target: Player): number {
		const side = lib.skill.xxtp_rules.xxtpAI.relation(player, target);
		let future = side * 3;
		const skills = target.getSkills(null, false, false).filter(id => lib.skill[id]?.limited && !lib.skill[id]?.juexingji && (target.awakenedSkills.includes(id) || (target === player && id === "xxtp_xiongsuan")));
		for (const id of skills) {
			future = Math.max(future, side * lib.skill.xxtp_rules.xxtpAI.limitedValue(target, id, player));
		}
		const delayed = lib.skill.xxtp_rules.tianxiangPending(target) ? 1 : 0;
		if (target === player && player.hp <= 1 + delayed) {
			return -10;
		}
		const reserve = game.players.length > 3 ? 2.8 : 1.5;
		const draw = lib.skill.xxtp_rules.xxtpAI.drawValue(player, player, 3);
		const danger = game.filterPlayer(current => lib.skill.xxtp_rules.xxtpAI.relation(player, current) < -0.3 && current.canUse({ name: "sha", isCard: true }, player, false)).length;
		if (target === player) {
			const healing = player.getCards("h").some(card => get.name(card, player) === "tao") ? 0.6 : 0;
			const risk = player.hp <= 2 ? danger * 0.65 : danger * 0.15;
			return lib.skill.xxtp_rules.xxtpAI.damageValue(player, target, player) + draw + future * 0.8 + healing - reserve - risk;
		}
		if (side > 0.3) {
			return lib.skill.xxtp_rules.xxtpAI.damageValue(player, target, player) + draw + (target.hp > 1 + delayed ? future * 0.7 : 0) - reserve - 0.6;
		}
		if (side >= -0.3) {
			return -reserve;
		}
		const kill = lib.skill.xxtp_rules.xxtpAI.deathEstimate(player, target);
		const endgame = game.players.length <= 3;
		// 关键干预仅看公开攻击窗口，不以“目标是主公”单独放行。
		const core = game.zhu;
		const emergency = core && core !== target && lib.skill.xxtp_rules.xxtpAI.relation(player, core) > 0.5 && core.hp <= 1 && target.countCards("h") >= 3 && target.canUse({ name: "sha", isCard: true }, core, false);
		if (!endgame && !emergency && kill < 0.8) {
			return -reserve;
		}
		const rawDamage = lib.skill.xxtp_rules.xxtpAI.damageValue(player, target, player);
		const death = rawDamage + (target === game.zhu && player.identity === "fan" ? 12 : 2);
		// 存活分支不能拿濒死死亡奖金；敌方的新能力按其可择机使用计价。
		const survival = -side * 1.4 + future * 1.25;
		let cheaper = 0;
		if (player.getCards("h").some(card => ["sha", "juedou", "huogong"].includes(get.name(card, player) || "") && player.canUse(card, target))) {
			cheaper = 2.5;
		}
		return kill * death + (1 - kill) * survival + draw - reserve - cheaper - (emergency ? 0 : 1) + lib.skill.xxtp_rules.xxtpAI.huaxiongDamagePressure(player, target, player);
	},
	/** 乱武局部期望：最近目标按每名被要求者自己的关系选择，拒绝则纯失血。 */
	luanwuValue(player: Player): number {
		let value = 0;
		for (const actor of game.filterPlayer(current => current !== player).sortBySeat(player)) {
			const others = game.filterPlayer(current => current !== actor);
			const distance = Math.min(...others.map(current => get.distance(actor, current)));
			const nearest = others.filter(current => get.distance(actor, current) === distance && actor.canUse({ name: "sha", isCard: true }, current, false));
			// 预测他人行动时仍站在当前决策者的信息集内，绝不把 actor 的暗身份当作已知。
			const alignment = lib.skill.xxtp_rules.xxtpAI.relation(player, actor);
			const harm = (target: Player) => lib.skill.xxtp_rules.xxtpAI.damageValue(player, target, actor) + lib.skill.xxtp_rules.xxtpAI.huaxiongDamagePressure(player, target, actor);
			const preference = (target: Player) => harm(target) * alignment;
			const preferred = nearest.sort((a, b) => preference(b) - preference(a))[0];
			const available = lib.skill.xxtp_rules.xxtpAI.clamp(lib.skill.xxtp_rules.xxtpAI.shaCount(player, actor), 0, 1);
			const personalRisk = actor.hp <= 1 ? 9 : actor.hp === 2 ? 3.2 : 1.4;
			const willing = preferred && preference(preferred) - 0.7 > -personalRisk;
			value += willing ? available * harm(preferred) * 0.65 + (1 - available) * lib.skill.xxtp_rules.xxtpAI.loseHpValue(player, actor) : lib.skill.xxtp_rules.xxtpAI.loseHpValue(player, actor);
		}
		return value - 1.5;
	},
	/** 只给本扩展技能挂载策略，不修改基础牌或全局杀/闪 AI。 */
	installSkillAI(skills: Record<string, any>): void {
		const conversion = {
			respondSha: true,
			order: (item: unknown, player: Player) => get.order({ name: "sha" }, player) + 0.1,
			skillTagFilter(player: Player) {
				// 被他人询问能力标签时不检查该角色暗手牌，只给粗略能力估计。
				return player.countCards("hes") > 0;
			},
		};
		const configs: Record<string, any> = {
			xxtp_xunxun: { threaten: 1.2 },
			xxtp_wangxi: { maixie: true, threaten: 1.15 },
			xxtp_ganglie: { maixie: true, threaten: 0.8 },
			xxtp_qingjian: { threaten: 1.3 },
			xxtp_luoyi: { threaten: 1.6 },
			xxtp_yijue: conversion,
			xxtp_wusheng: conversion,
			xxtp_paoxiao: {
				threaten: 1.8,
				effect: {
					player(card: Card, player: Player) {
						if (card.name === "jiu" && !player.isDying() && get.event().type !== "dying" && lib.skill.xxtp_rules.xxtpAI.drinkScore(player) <= 0) {
							return "zeroplayertarget";
						}
					},
				},
			},
			xxtp_shijiu: { order: 3.2, result: { player: (player: Player) => lib.skill.xxtp_rules.xxtpAI.drinkScore(player) } },
			xxtp_qianxi: { threaten: 1.5 },
			xxtp_yinghun: { maixie: true, threaten: (player: Player, target: Player) => 1 + target.getDamagedHp() * 0.3 },
			xxtp_tianxiang: { threaten: 0.8 },
			xxtp_piaoling: { combo: "xxtp_tianxiang" },
			xxtp_fenming: {
				order: (item: unknown, player: Player) => lib.skill.xxtp_rules.xxtpAI.fenmingOrder(player),
				result: { player: (player: Player) => lib.skill.xxtp_rules.xxtpAI.fenmingValue(player) },
				effect: {
					player(card: Card, player: Player, target: Player) {
						if (card?.name !== "tiesuo" || !target || !player?.hasSkill?.("xxtp_fenming")) {
							return;
						}
						const plan = lib.skill.xxtp_rules.xxtpAI.tiesuoPlan(player);
						if (!plan.targets.length) {
							return;
						}
						// 非计划目标直接回到零分，不借宿主对真实身份的隐藏态度延长第二目标；
						// 计划内目标把发动者收益设为固定正分并清空目标收益，最终只乘发动者自身态度，
						// 避免公开关系与宿主对目标的态度方向相反时把已计划目标压成负分。
						if (!plan.targets.includes(target)) {
							return "zeroplayertarget";
						}
						return [0, 100, 0, 0];
					},
				},
			},
			xxtp_duanxie: { threaten: 1.2 },
			xxtp_yaowu: {
				threaten: (player: Player, target: Player) => (target.hp > 3 ? 1.5 : 0.8),
				effect: {
					target(card: Card, source: Player, target: Player) {
						if (!source || !target || source === target || !target.hasSkill("xxtp_yaowu")) {
							return;
						}
						let multiplier = 1;
						let applied = false;
						const ai = lib.skill.xxtp_rules.xxtpAI;
						if (get.tag(card, "damage") && target.hp > 1) {
							const base = Math.abs(ai.loseHpValue(target, target));
							const actual = Math.max(0, 1 - (target.hujia || 0));
							multiplier = ai.clamp(1 - ai.yaowuFollowValue(target, target, source, actual) / Math.max(1, base), 0.3, 2.2);
							applied = true;
						}
						let adjustment = 0;
						const damageTag = get.tag(card, "damage");
						const loseHpTag = get.tag(card, "loseHp");
						const recoverTag = get.tag(card, "recover");
						if (damageTag) {
							const count = Number(damageTag);
							adjustment -= ai.huaxiongDamagePressure(source, target, source, Number.isFinite(count) && count > 0 ? count : 1);
						} else if (loseHpTag) {
							const count = Number(loseHpTag);
							adjustment -= ai.huaxiongLoseHpPressure(source, target, source, Number.isFinite(count) && count > 0 ? count : 1);
						} else if (recoverTag && target.isDamaged()) {
							const count = Number(recoverTag);
							// 治疗在目标价值中为正；重建高体力威胁会进一步降低敌对行动者的效用。
							adjustment += ai.huaxiongHealPressure(source, target, source, Number.isFinite(count) && count > 0 ? count : 1);
						}
						if (!applied && adjustment === 0) {
							return;
						}
						return [multiplier, adjustment];
					},
				},
			},
			xxtp_shizhan: { order: 6, result: { player: (player: Player, target: Player) => lib.skill.xxtp_rules.xxtpAI.shizhanValue(player, target) } },
			xxtp_duliang: { threaten: 1.5 },
			xxtp_yongsi: { threaten: 1.4 },
			xxtp_langxi: { threaten: 1.5 },
			xxtp_xiongsuan: { order: 7, result: { player: (player: Player, target: Player) => lib.skill.xxtp_rules.xxtpAI.xiongsuanValue(player, target) } },
			xxtp_luanwu: { order: 8, result: { player: (player: Player) => lib.skill.xxtp_rules.xxtpAI.luanwuValue(player) } },
		};
		for (const [id, ai] of Object.entries(configs)) {
			skills[id].ai = ai;
		}
		skills.xxtp_yijue.check = (card: Card) => lib.skill.xxtp_rules.xxtpAI.conversionCheck(card, get.player());
		skills.xxtp_wusheng.check = (card: Card) => lib.skill.xxtp_rules.xxtpAI.conversionCheck(card, get.player());
		skills.xxtp_shijiu.check = (card: Card) => 6 - lib.skill.xxtp_rules.xxtpAI.cardCost(card, get.player());
		skills.xxtp_yijue.mod.aiOrder = (player: Player, card: Card, order: number) => (card.name === "sha" ? order - lib.skill.xxtp_rules.xxtpAI.awakeningCost(card, player) : undefined);
		skills.xxtp_paoxiao.mod.aiValue = (player: Player, card: Card, value: number) => (player.hasSkill("jiu") && get.position(card) === "h" ? Math.max(value, lib.skill.xxtp_rules.xxtpAI.cardCost(card, player)) : undefined);
		// 实体铁索也使用陈董的战线计划（不含奋命的自身连环），避免通用估值在目标无属性联动时让 AI 重铸或保留。
		skills.xxtp_fenming.mod = { ...(skills.xxtp_fenming.mod ?? {}), aiOrder: (player: Player, card: Card, order: number) => (card?.name === "tiesuo" && player?.hasSkill?.("xxtp_fenming") && (typeof player.isPhaseUsing === "function" ? player.isPhaseUsing() : _status.currentPhase === player) && lib.skill.xxtp_rules.xxtpAI.tiesuoPlan(player).targets.length ? Math.max(order, 8.8) : order) };
	},
};
