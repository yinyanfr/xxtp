interface XunxunTurn {
	qualified: boolean;
	closed: boolean;
}

// 回合事件不进入 storage/重连载荷；主控端负责资格，客机只处理标准选择。
const turns = new WeakMap<GameEvent, XunxunTurn>();

function ownTurn(event: GameEvent, player: Player): GameEvent | undefined {
	const turn = event.name === "phase" ? event : event.getParent("phase");
	return turn?.name === "phase" && turn.player === player ? turn : undefined;
}

/** 只登记本人的当前回合，结束阶段窗口已经关闭时不能重新取得资格。 */
export function qualifyXunxun(event: GameEvent, player: Player): void {
	const turn = ownTurn(event, player);
	if (turn && !turns.get(turn)?.closed) {
		turns.set(turn, { qualified: true, closed: false });
	}
}

export function xunxunReady(event: GameEvent, player: Player): boolean {
	const turn = ownTurn(event, player);
	const state = turn && turns.get(turn);
	return !!state?.qualified && !state.closed;
}

export function xunxunWindowOpen(event: GameEvent, player: Player): boolean {
	const turn = ownTurn(event, player);
	return !!turn && !turns.get(turn)?.closed;
}

/** 首次实际进入结束阶段即关闭窗口，与是否仍持有技能、是否确认发动无关。 */
export function consumeXunxun(event: GameEvent, player: Player): boolean {
	const turn = ownTurn(event, player);
	if (!turn || turns.get(turn)?.closed) {
		return false;
	}
	const ready = !!turns.get(turn)?.qualified;
	turns.set(turn, { qualified: false, closed: true });
	return ready;
}
