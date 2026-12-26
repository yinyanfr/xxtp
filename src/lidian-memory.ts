import { ui } from "noname";

interface BottomMemory {
	observer: MutationObserver;
	cards: Card[];
	placing: Map<Node, Card>;
}

const memories = new WeakMap<Player, BottomMemory>();

function applyChanges(memory: BottomMemory, changes: MutationRecord[]): void {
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
}

/**
 * 只接受本人本次合法观看、即将置底的牌。由实际追加记录建立底部顺序，
 * 因而置底被阻止、牌被销毁或置底期间插入其他移动时不会伪造确定性。
 */
export function beginLidianBottom(player: Player, cards: Card[]): () => void {
	let memory = memories.get(player);
	if (!memory) {
		const observer = new MutationObserver(changes => applyChanges(memory!, changes));
		memory = { observer, cards: [], placing: new Map() };
		observer.observe(ui.cardPile, { childList: true });
		memories.set(player, memory);
	}
	applyChanges(memory, memory.observer.takeRecords());
	memory.placing = new Map(cards.map(card => [card, { name: card.name, suit: card.suit, number: card.number, nature: card.nature } as Card]));
	const current = memory;
	return () => {
		applyChanges(current, current.observer.takeRecords());
		current.placing.clear();
	};
}

/** 返回本人合法记忆的副本；没有记忆时按未知牌估价，不读取牌堆补全。 */
export function lidianBottom(player: Player): Card[] {
	const memory = memories.get(player);
	if (!memory) {
		return [];
	}
	applyChanges(memory, memory.observer.takeRecords());
	return memory.cards.map(card => ({ ...card }) as Card);
}
