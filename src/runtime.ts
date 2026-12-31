import { _status, game, get, lib, ui } from "noname";

interface PublicPlayerState {
	storage: Record<string, unknown>;
	skills: string[];
	awakened: string[];
	marks: string[];
}

interface BottomMemory {
	observer: MutationObserver;
	cards: Card[];
	placing: Map<Node, Card>;
}

/** 永久全局规则不依赖施术者存活或继续持有技能；共享状态与助手均挂在全局规则技能上。 */
export const runtimeSkills: Record<string, any> = {
	xxtp_luanwu_registry: {
		charlotte: true,
		register(id: string) {
			lib.skill.xxtp_rules.registerLuanwu(id);
		},
		init(player) {
			for (const id of player.getStorage("xxtp_luanwu_registry")) {
				lib.skill.xxtp_rules.registerLuanwu(id);
			}
		},
	},
	xxtp_tianxiang_history: {
		charlotte: true,
		marktext: "赠",
		intro: {
			content(storage, player) {
				const others = game.filterPlayer(target => target !== player);
				const seen = lib.skill.xxtp_rules.tianxiangHistory(player);
				const list = (received: boolean) => get.translation(others.filter(target => seen.includes(lib.skill.xxtp_rules.tianxiangRecipientId(target)) === received)) || "无";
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
		// 共享状态：实体牌、事件对象与 AI 私有记忆不进入 storage 或重连载荷。
		ambushes: new Map<Player, { owner: Player; card: Card }>(),
		grain: new Map<Player, Card[]>(),
		recoveries: [] as { owner: Player; use: GameEvent; cards: Card[] }[],
		gifts: new Map<GameEvent, Set<Player>>(),
		luanwuInstance: 0,
		lidianTurns: new WeakMap<GameEvent, { qualified: boolean; closed: boolean }>(),
		lidianMemories: new WeakMap<Player, BottomMemory>(),
		reconnectSnapshots: {} as Record<string, PublicPlayerState>,
		reconnectDefinitions: [] as string[],
		publicStorageKeys: new Set(["xxtp_grain_count", "xxtp_qianxi_mark", "xxtp_qianxi_block", "xxtp_luanwu_registry", "xxtp_deferred_pending", "xxtp_deferred_resolved", "xxtp_tianxiang_recipient_id", "xxtp_tianxiang_history", "xxtp_tianxiang_pending", "xxtp_piaoling_choice", "xxtp_voice_awakened"]),

		grainCards(player: Player): Card[] {
			return lib.skill.xxtp_rules.grain.get(player) ?? [];
		},
		grainCount(player: Player): number {
			return player.storage.xxtp_grain_count ?? lib.skill.xxtp_rules.grainCards(player).length;
		},
		syncGrain(player: Player): void {
			player.storage.xxtp_grain_count = lib.skill.xxtp_rules.grainCards(player).length;
			lib.skill.xxtp_rules.syncPublicStorage(player, "xxtp_grain_count");
		},
		unmarkAmbush(target: Player): void {
			target.storage.xxtp_qianxi_mark = false;
			lib.skill.xxtp_rules.syncPublicStorage(target, "xxtp_qianxi_mark");
			target.unmarkSkill("xxtp_qianxi_mark");
			lib.skill.xxtp_rules.capturePublicState();
		},
		/** 失技仅清理本人放置的牌；死亡时还须清理附在本人身上的他人伏牌。 */
		clearAmbushes(owner: Player, includeTarget = false): void {
			if (game.online) {
				return;
			}
			const self = lib.skill.xxtp_rules;
			for (const [target, entry] of self.ambushes) {
				if (entry.owner === owner || (includeTarget && target === owner)) {
					self.ambushes.delete(target);
					self.unmarkAmbush(target);
					game.cardsDiscard([entry.card]);
				}
			}
		},
		clearGrain(player: Player): void {
			if (game.online) {
				return;
			}
			const self = lib.skill.xxtp_rules;
			const cards = self.grainCards(player);
			self.grain.delete(player);
			self.syncGrain(player);
			player.unmarkSkill("xxtp_duliang");
			self.capturePublicState();
			if (cards.length) {
				game.cardsDiscard(cards);
			}
		},
		phaseOf(event: GameEvent): GameEvent {
			return event.getParent("phase")!;
		},
		phaseId(phase: GameEvent): string {
			return (phase.xxtp_phase_id ??= `xxtp_phase_${get.id()}`);
		},
		/** UI、AI 与执行入口共用实例状态；不以显示名或每回合次数判断。 */
		luanwuAvailable(player: Player, id: string): boolean {
			return player.isIn() && player.hasSkill(id) && !player.awakenedSkills.includes(id) && player.storage[id] !== true;
		},
		/** 恢复已保存的内部 ID 只注册定义，不授予技能或改写已用状态。 */
		registerLuanwu(id: string): void {
			const self = lib.skill.xxtp_rules;
			self.rememberDefinition(id);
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
		},
		/** 凶算每次授予独立的限定技标识，已有同名乱武的状态不变。 */
		grantLuanwu(target: Player): string {
			const self = lib.skill.xxtp_rules;
			let id: string;
			do {
				id = `xxtp_luanwu_instance_${++self.luanwuInstance}`;
			} while (lib.skill[id] || [...game.players, ...game.dead].some(player => player.getStorage("xxtp_luanwu_registry").includes(id)));
			self.registerLuanwu(id);
			game.broadcast(function (skill) {
				lib.skill.xxtp_luanwu_registry.register(skill);
			}, id);
			game.addVideo("xxtp_luanwu_register", target, id);
			const ids = target.getStorage("xxtp_luanwu_registry").slice();
			ids.push(id);
			target.storage.xxtp_luanwu_registry = ids;
			self.syncPublicStorage(target, "xxtp_luanwu_registry");
			target.addSkill("xxtp_luanwu_registry");
			target.addSkill(id);
			self.capturePublicState();
			game.log(target, "获得了〖乱武〗实例", `#g${id}`);
			return id;
		},
		/** 同一凶算内容事件只登记一次，结算记录独立于源角色存续。 */
		deferXiongsuan(event: GameEvent, target: Player, skill?: string): void {
			if (event.xxtp_deferred) {
				return;
			}
			const self = lib.skill.xxtp_rules;
			event.xxtp_deferred = `xxtp_deferred_${get.id()}`;
			const pending = (target.storage.xxtp_deferred_pending ??= []);
			pending.push({ id: event.xxtp_deferred, phase: self.phaseId(self.phaseOf(event)), skill });
			self.syncPublicStorage(target, "xxtp_deferred_pending");
		},
		/** 持久公开历史与本回合待失血集合分开；按小乔实例保存来源。 */
		tianxiangHistory(player: Player): string[] {
			return player.getStorage("xxtp_tianxiang_history");
		},
		/** 录像不还原引擎 playerid，改用受赠时同步到角色自身的稳定历史标识。 */
		tianxiangRecipientId(player: Player): string {
			return player.storage.xxtp_tianxiang_recipient_id ?? player.playerid!;
		},
		tianxiangGiving(player: Player): boolean {
			return player.storage.xxtp_piaoling_choice !== "give";
		},
		tianxiangPending(player: Player, phase?: GameEvent): boolean {
			const ids = player.getStorage("xxtp_tianxiang_pending");
			const gifts = lib.skill.xxtp_rules.gifts;
			return phase ? ids.includes(phase.xxtp_phase_id) || !!gifts.get(phase)?.has(player) : ids.length > 0 || [...gifts.values()].some(set => set.has(player));
		},
		recordTianxiang(player: Player, target: Player): void {
			const self = lib.skill.xxtp_rules;
			if (!target.storage.xxtp_tianxiang_recipient_id) {
				target.storage.xxtp_tianxiang_recipient_id = target.playerid!;
				self.syncPublicStorage(target, "xxtp_tianxiang_recipient_id");
			}
			const recipient = self.tianxiangRecipientId(target);
			const ids = self.tianxiangHistory(player).slice();
			if (!ids.includes(recipient)) {
				ids.push(recipient);
				player.storage.xxtp_tianxiang_history = ids;
				self.syncPublicStorage(player, "xxtp_tianxiang_history");
				player.markSkill("xxtp_tianxiang_history");
				self.capturePublicState();
			}
		},
		/** 当前回合待失血单独同步；按回合而非小乔来源去重。 */
		registerTianxiangLoss(phase: GameEvent, target: Player): void {
			const self = lib.skill.xxtp_rules;
			if (!self.gifts.has(phase)) {
				self.gifts.set(phase, new Set());
			}
			self.gifts.get(phase)!.add(target);
			const pending: string[] = target.getStorage("xxtp_tianxiang_pending").slice();
			if (!pending.includes(self.phaseId(phase))) {
				pending.push(self.phaseId(phase));
				target.storage.xxtp_tianxiang_pending = pending;
				self.syncPublicStorage(target, "xxtp_tianxiang_pending");
				target.markSkill("xxtp_tianxiang_pending");
				self.capturePublicState();
			}
		},
		lidianOwnTurn(event: GameEvent, player: Player): GameEvent | undefined {
			const turn = event.name === "phase" ? event : event.getParent("phase");
			return turn?.name === "phase" && turn.player === player ? turn : undefined;
		},
		/** 只登记本人的当前回合，结束阶段窗口已经关闭时不能重新取得资格。 */
		qualifyXunxun(event: GameEvent, player: Player): void {
			const self = lib.skill.xxtp_rules;
			const turn = self.lidianOwnTurn(event, player);
			if (turn && !self.lidianTurns.get(turn)?.closed) {
				self.lidianTurns.set(turn, { qualified: true, closed: false });
			}
		},
		xunxunReady(event: GameEvent, player: Player): boolean {
			const self = lib.skill.xxtp_rules;
			const turn = self.lidianOwnTurn(event, player);
			const state = turn && self.lidianTurns.get(turn);
			return !!state?.qualified && !state.closed;
		},
		xunxunWindowOpen(event: GameEvent, player: Player): boolean {
			const self = lib.skill.xxtp_rules;
			const turn = self.lidianOwnTurn(event, player);
			return !!turn && !self.lidianTurns.get(turn)?.closed;
		},
		/** 首次实际进入结束阶段即关闭窗口，与是否仍持有技能、是否确认发动无关。 */
		consumeXunxun(event: GameEvent, player: Player): boolean {
			const self = lib.skill.xxtp_rules;
			const turn = self.lidianOwnTurn(event, player);
			if (!turn || self.lidianTurns.get(turn)?.closed) {
				return false;
			}
			const ready = !!self.lidianTurns.get(turn)?.qualified;
			self.lidianTurns.set(turn, { qualified: false, closed: true });
			return ready;
		},
		applyLidianMemoryChanges(memory: BottomMemory, changes: MutationRecord[]): void {
			for (const change of changes) {
				// 不查看节点牌面或扫描真实牌堆。无法证明不影响底部的移动一律使旧知识失效。
				if (change.removedNodes.length) {
					memory.cards = [];
				}
				for (const node of Array.from(change.addedNodes)) {
					const known = memory.placing.get(node);
					if (known && change.nextSibling === null) {
						memory.cards.unshift(known);
					} else {
						memory.cards = [];
					}
				}
			}
		},
		/**
		 * 只接受本人本次合法观看、即将置底的牌。由实际追加记录建立底部顺序，
		 * 因而置底被阻止、牌被销毁或置底期间插入其他移动时不会伪造确定性。
		 */
		beginLidianBottom(player: Player, cards: Card[]): () => void {
			const self = lib.skill.xxtp_rules;
			let memory = self.lidianMemories.get(player);
			if (!memory) {
				const observer = new MutationObserver(changes => lib.skill.xxtp_rules.applyLidianMemoryChanges(memory!, changes));
				memory = { observer, cards: [], placing: new Map() };
				observer.observe(ui.cardPile, { childList: true });
				self.lidianMemories.set(player, memory);
			}
			self.applyLidianMemoryChanges(memory, memory.observer.takeRecords());
			memory.placing = new Map(cards.map(card => [card, { name: card.name, suit: card.suit, number: card.number, nature: card.nature } as Card]));
			const current = memory;
			return () => {
				lib.skill.xxtp_rules.applyLidianMemoryChanges(current, current.observer.takeRecords());
				current.placing.clear();
			};
		},
		/** 返回本人合法记忆的副本；没有记忆时按未知牌估价，不读取牌堆补全。 */
		lidianBottom(player: Player): Card[] {
			const self = lib.skill.xxtp_rules;
			const memory = self.lidianMemories.get(player);
			if (!memory) {
				return [];
			}
			self.applyLidianMemoryChanges(memory, memory.observer.takeRecords());
			return memory.cards.map(card => ({ ...card }) as Card);
		},
		async distribute(player, end = false) {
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
			const finishMemory = lib.skill.xxtp_rules.beginLidianBottom(player, bottom);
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
		},
		/** 伤害入口和恂恂主动入口共用牌移动，不依赖或伪造伤害事件。 */
		async executeWangxi(player, target, control) {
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
		},
		/** 仅发给正在选择的玩家；不向旁观者或其他玩家提前泄露未确认的目标。 */
		yinghunPreview(player: Player, id: string, rows: { target: Player; text: string }[]): void {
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
		},
		discardedHearts(event, player) {
			if (event.name === "lose" && event.getlx === false) {
				return [];
			}
			// 同时弃置的 getl 聚合对象不保留花色快照，须查找对应的底层失牌事件。
			const losses = event.name === "loseAsync" ? player.getHistory("lose", loss => loss.getParent("loseAsync") === event) : [event.getl?.(player)];
			return [...new Set<Card>(losses.filter(loss => loss?.type === "discard").flatMap(loss => (loss.xxtp_hearts || []).filter(card => loss.cards2.includes(card) && get.position(card) === "d")))];
		},
		factions(): number {
			return new Set(game.filterPlayer().map(player => player.group)).size;
		},
		usedLimited(target): string[] {
			return target.getSkills(null, false, false).filter(skill => lib.skill[skill]?.limited && !lib.skill[skill]?.juexingji && target.awakenedSkills.includes(skill));
		},
		/**
		 * 使用宿主原生说明区与短控制按钮呈现效果分支。完整说明只进入 choiceList，
		 * AI 与规则仍通过稳定语义值映射回当前选项。
		 */
		async chooseSkillOption(player: Player, options: { value: string; label: string }[], prompt: string, aiChoice: string, optional = false): Promise<string | undefined> {
			if (!options.length) {
				return undefined;
			}
			// 只剩一项时不展示选项列表：允许拒绝时用宿主原生确认/取消，强制项直接继续。
			if (options.length === 1) {
				const option = options[0];
				if (!optional) {
					return option.value;
				}
				const confirmed = await player
					.chooseBool({
						prompt,
						prompt2: option.label,
						ai: () => {
							const event = get.event();
							return event.xxtp_choice === event.xxtp_value;
						},
					})
					.set("xxtp_choice", aiChoice)
					.set("xxtp_value", option.value)
					.forResult();
				return confirmed.bool ? option.value : "cancel2";
			}
			const values = options.map(entry => entry.value);
			const labels = options.map(entry => entry.label);
			const controls = values.map((_, index) => `选项${get.cnNumber(index + 1, true)}`);
			const fallback = optional ? "cancel2" : options[0].value;
			const result = await player
				.chooseControl({
					controls: optional ? [...controls, "cancel2"] : controls,
					choiceList: labels,
					prompt,
					ai: () => {
						const event = get.event();
						if (event.xxtp_optional && event.xxtp_choice === "cancel2") {
							return "cancel2";
						}
						const index = event.xxtp_values?.indexOf(event.xxtp_choice) ?? -1;
						return index >= 0 ? event.xxtp_controls[index] : event.xxtp_fallback_control;
					},
				})
				.set("xxtp_choice", aiChoice)
				.set("xxtp_values", values)
				.set("xxtp_controls", controls)
				.set("xxtp_optional", optional)
				.set("xxtp_fallback_control", optional ? "cancel2" : controls[0])
				.forResult();
			if (optional && result.control === "cancel2") {
				return "cancel2";
			}
			const index = controls.indexOf(result.control);
			return index >= 0 ? values[index] : fallback;
		},
		isPublicStorage(key: string, value: unknown): boolean {
			const self = lib.skill.xxtp_rules;
			return self.publicStorageKeys.has(key) || ((/^xxtp_luanwu_instance_\d+$/.test(key) || !!lib.skill[key]?.limited || !!lib.skill[key]?.juexingji) && typeof value === "boolean");
		},
		installReconnect(): void {
			const self = lib.skill.xxtp_rules;
			_status.postReconnect.xxtp = [
				function (ids, states) {
					ids.forEach(id => lib.skill.xxtp_luanwu_registry.register(id));
					// 本体在 postReconnect 之后同步创建角色；微任务不轮询，也不占用 onreconnect 单槽。
					queueMicrotask(() => lib.skill.xxtp_rules.restorePublicState(states));
				},
				self.reconnectDefinitions,
				self.reconnectSnapshots,
			];
		},
		rememberDefinition(id: string): void {
			const definitions = lib.skill.xxtp_rules.reconnectDefinitions;
			if (!definitions.includes(id)) {
				definitions.push(id);
			}
		},
		/** 仅可传入本包公开 storage 键；不代替引擎的实体牌移动事件。 */
		syncPublicStorage(player: Player, key: string): void {
			const self = lib.skill.xxtp_rules;
			const hasValue = self.isPublicStorage(key, player.storage[key]);
			if (!hasValue && !lib.skill[key]?.limited) {
				throw new TypeError(`不是可同步的公开技能状态：${key}`);
			}
			const used = lib.skill[key]?.limited || lib.skill[key]?.juexingji ? player.awakenedSkills.includes(key) : null;
			player.syncStorage(key);
			game.broadcast(
				function (target, name, value, hasValue, used) {
					// skillState 不包含 awakenedSkills；重连后恢复实例时也须解除客机的禁用状态。
					if (used === true) {
						target.awakenSkill(name);
					} else if (used === false) {
						target.restoreSkill(name, true);
					}
					if (hasValue) {
						target.storage[name] = value;
					}
					target.updateMarks();
				},
				player,
				key,
				// 其他包的限定技可能以对象保存私有信息，只发送其可用性，不发送该对象。
				hasValue ? player.storage[key] : null,
				hasValue,
				used
			);
			self.capturePublicState();
		},
		capturePublicState(): void {
			if (game.online || _status.video) {
				return;
			}
			const self = lib.skill.xxtp_rules;
			for (const player of [...game.players, ...game.dead]) {
				if (!player.playerid) {
					continue;
				}
				const storage = Object.fromEntries(Object.entries(player.storage).filter(([key, value]) => self.isPublicStorage(key, value)));
				self.reconnectSnapshots[player.playerid] = {
					storage: JSON.parse(JSON.stringify(storage)),
					skills: player.getSkills(null, false, false).filter(id => id.startsWith("xxtp_")),
					awakened: player.awakenedSkills.filter(id => id.startsWith("xxtp_") || lib.skill[id]?.limited),
					marks: Object.keys(player.marks).filter(id => id.startsWith("xxtp_")),
				};
			}
		},
		/** 重连只恢复客机显示和选牌能力，不重放授予、伤害或回合后回调。 */
		restorePublicState(states: Record<string, PublicPlayerState>): void {
			const self = lib.skill.xxtp_rules;
			for (const [id, state] of Object.entries(states)) {
				const player = lib.playerOL[id];
				if (!player) {
					continue;
				}
				for (const key of Object.keys(player.storage).filter(key => self.isPublicStorage(key, player.storage[key]))) {
					delete player.storage[key];
				}
				Object.assign(player.storage, state.storage);
				for (const skill of player.getSkills(null, false, false).filter(skill => skill.startsWith("xxtp_") && !state.skills.includes(skill))) {
					player.removeSkill(skill);
				}
				for (const skill of state.skills) {
					player.addSkill(skill);
				}
				for (const skill of [...new Set([...player.awakenedSkills, ...state.awakened])].filter(skill => skill.startsWith("xxtp_") || lib.skill[skill]?.limited)) {
					if (state.awakened.includes(skill)) {
						player.awakenSkill(skill);
					} else {
						player.restoreSkill(skill, true);
					}
				}
				for (const skill of Object.keys(player.marks).filter(skill => skill.startsWith("xxtp_") && !state.marks.includes(skill))) {
					player.unmarkSkill(skill, true);
				}
				for (const skill of state.marks) {
					player.markSkill(skill, undefined, undefined, true);
				}
				player.updateMarks();
			}
		},
		resetPublicState(): void {
			const self = lib.skill.xxtp_rules;
			for (const id of Object.keys(self.reconnectSnapshots)) {
				delete self.reconnectSnapshots[id];
			}
			self.reconnectDefinitions.length = 0;
		},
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
			const self = lib.skill.xxtp_rules;
			if (trigger.name === "die") {
				self.clearAmbushes(trigger.player, true);
				self.clearGrain(trigger.player);
				return;
			}
			const turn = self.phaseId(trigger);
			const recipients = new Set([...(self.gifts.get(trigger) ?? []), ...[...game.players, ...game.dead].filter(target => target.getStorage("xxtp_tianxiang_pending").includes(turn))]);
			self.gifts.delete(trigger);
			if (recipients.size) {
				for (const target of recipients) {
					target.storage.xxtp_tianxiang_pending = target.getStorage("xxtp_tianxiang_pending").filter(id => id !== turn);
					self.syncPublicStorage(target, "xxtp_tianxiang_pending");
					if (!target.storage.xxtp_tianxiang_pending.length) {
						target.unmarkSkill("xxtp_tianxiang_pending");
					}
				}
				self.capturePublicState();
				for (const target of [...recipients].sortBySeat(trigger.player)) {
					if (target.isIn()) {
						for (const owner of lib.skill.xxtp_voice_cards.tianxiangSources.get(trigger) ?? []) {
							lib.skill.xxtp_voice_cards.playVoice(owner, "xiaoqiao", "tianxiang_after", trigger);
						}
						await target.loseHp(1);
					}
				}
			}
			lib.skill.xxtp_voice_cards.tianxiangSources.delete(trigger);
			const pending = [...game.players, ...game.dead].flatMap(target => (target.storage.xxtp_deferred_pending ?? []).filter(entry => entry.phase === turn).map(entry => ({ ...entry, target })));
			for (const entry of pending) {
				entry.target.storage.xxtp_deferred_pending = entry.target.storage.xxtp_deferred_pending.filter(current => current.id !== entry.id);
				self.syncPublicStorage(entry.target, "xxtp_deferred_pending");
				const resolved = entry.target.getStorage("xxtp_deferred_resolved").slice();
				if (resolved.includes(entry.id)) {
					continue;
				}
				// 在任何实际恢复/授权之前消费回调，重复投递不得产生第二次效果。
				resolved.push(entry.id);
				entry.target.storage.xxtp_deferred_resolved = resolved;
				self.syncPublicStorage(entry.target, "xxtp_deferred_resolved");
				if (!entry.target.isIn()) {
					continue;
				}
				if (entry.skill) {
					// 已发动的限定技被引擎禁用，但仍然属于该角色，不能用默认 hasSkill 过滤它。
					if (entry.target.getSkills(null, false, false).includes(entry.skill) && lib.skill[entry.skill]?.limited && !lib.skill[entry.skill]?.juexingji && entry.target.awakenedSkills.includes(entry.skill)) {
						entry.target.restoreSkill(entry.skill);
						self.syncPublicStorage(entry.target, entry.skill);
						game.log(entry.target, "恢复了限定技实例", `#g${entry.skill}`);
					}
				} else {
					self.grantLuanwu(entry.target);
				}
			}
			// 无实体牌进入弃牌堆时也释放已完成的回收记录。
			for (let i = self.recoveries.length - 1; i >= 0; i--) {
				if (self.recoveries[i].use.finished) {
					self.recoveries.splice(i, 1);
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
			const self = lib.skill.xxtp_rules;
			if (trigger.name === "game") {
				self.ambushes.clear();
				self.grain.clear();
				self.recoveries.length = 0;
				self.gifts.clear();
				self.resetPublicState();
			}
			self.capturePublicState();
		},
	},
	xxtp_qianxi_recycle: {
		trigger: { global: "cardsDiscardAfter" },
		forced: true,
		popup: false,
		charlotte: true,
		filter(event, player) {
			const ordering = event.getParent();
			return ordering.name === "orderingDiscard" && lib.skill.xxtp_rules.recoveries.some(entry => entry.owner === player && entry.use === ordering.relatedEvent);
		},
		async content(event, trigger, player) {
			const ordering = trigger.getParent();
			if (ordering.name !== "orderingDiscard") {
				return;
			}
			const self = lib.skill.xxtp_rules;
			const related = ordering.relatedEvent || ordering.getParent();
			// 每名拥有回收效果的角色各自进入触发队列，保留引擎的座次竞争顺序。
			const entries = self.recoveries.filter(entry => entry.owner === player && entry.use === related);
			for (const entry of entries) {
				self.recoveries.splice(self.recoveries.indexOf(entry), 1);
				const cards = entry.cards.filter(card => trigger.cards.includes(card) && get.position(card) === "d");
				if (entry.owner.isIn() && cards.length) {
					const gaining = entry.owner.gain({ cards, animate: "gain2" });
					await gaining;
					if (entry.owner.getHistory("gain").includes(gaining) && gaining.getg(entry.owner).length) {
						lib.skill.xxtp_voice_cards.playVoice(entry.owner, "madai", "qianxi_mismatch", related);
					}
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
