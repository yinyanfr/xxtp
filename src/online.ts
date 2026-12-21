import { _status, game, lib } from "noname";

/** 这里只保存公开的扩展状态；实体牌、事件对象和 AI 的埋牌记忆不得进入重连载荷。 */
interface PublicPlayerState {
	storage: Record<string, unknown>;
	skills: string[];
	awakened: string[];
	marks: string[];
}

const snapshots: Record<string, PublicPlayerState> = {};
const definitions: string[] = [];
const publicStorageKeys = new Set(["xxtp_grain_count", "xxtp_qianxi_mark", "xxtp_qianxi_block", "xxtp_luanwu_registry", "xxtp_deferred_pending", "xxtp_deferred_resolved", "xxtp_tianxiang_recipient_id", "xxtp_tianxiang_history", "xxtp_tianxiang_pending", "xxtp_piaoling_choice"]);

function isPublicStorage(key: string, value: unknown): boolean {
	return publicStorageKeys.has(key) || ((/^xxtp_luanwu_instance_\d+$/.test(key) || !!lib.skill[key]?.limited || !!lib.skill[key]?.juexingji) && typeof value === "boolean");
}

export function installReconnect(): void {
	_status.postReconnect.xxtp = [
		function (ids, states) {
			ids.forEach(id => lib.skill.xxtp_luanwu_registry.register(id));
			// 本体在 postReconnect 之后同步创建角色；微任务不轮询，也不占用 onreconnect 单槽。
			queueMicrotask(() => lib.skill.xxtp_rules.restorePublicState(states));
		},
		definitions,
		snapshots,
	];
}

export function rememberDefinition(id: string): void {
	if (!definitions.includes(id)) {
		definitions.push(id);
	}
}

/** 仅可传入本包公开 storage 键；不代替引擎的实体牌移动事件。 */
export function syncPublicStorage(player: Player, key: string): void {
	const hasValue = isPublicStorage(key, player.storage[key]);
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
	capturePublicState();
}

export function capturePublicState(): void {
	if (game.online || _status.video) {
		return;
	}
	for (const player of [...game.players, ...game.dead]) {
		if (!player.playerid) {
			continue;
		}
		const storage = Object.fromEntries(Object.entries(player.storage).filter(([key, value]) => isPublicStorage(key, value)));
		snapshots[player.playerid] = {
			storage: JSON.parse(JSON.stringify(storage)),
			skills: player.getSkills(null, false, false).filter(id => id.startsWith("xxtp_")),
			awakened: player.awakenedSkills.filter(id => id.startsWith("xxtp_") || lib.skill[id]?.limited),
			marks: Object.keys(player.marks).filter(id => id.startsWith("xxtp_")),
		};
	}
}

/** 重连只恢复客机显示和选牌能力，不重放授予、伤害或回合后回调。 */
export function restorePublicState(states: Record<string, PublicPlayerState>): void {
	for (const [id, state] of Object.entries(states)) {
		const player = lib.playerOL[id];
		if (!player) {
			continue;
		}
		for (const key of Object.keys(player.storage).filter(key => isPublicStorage(key, player.storage[key]))) {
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
}

export function resetPublicState(): void {
	for (const id of Object.keys(snapshots)) {
		delete snapshots[id];
	}
	definitions.length = 0;
}
