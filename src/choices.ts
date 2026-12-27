import { ui } from "noname";

let installed = false;

/** 只标记本包原生文字选择窗；保留宿主节点、监听器与关闭流程，不读取选择结果。 */
export function installChoicePresentation(): void {
	if (installed) {
		return;
	}
	installed = true;
	const decorate = (node: Element) => {
		const titles = node.matches(".xxtp-choice-title") ? [node] : Array.from(node.querySelectorAll(".xxtp-choice-title"));
		for (const title of titles) {
			const dialog = title.closest(".dialog");
			dialog?.classList.add("xxtp-choice-dialog");
			// arena 与手牌区处于不同层叠上下文，仅提高 z-index 仍可能被手牌遮挡。
			if (dialog && dialog.parentElement === ui.arena) {
				ui.window.appendChild(dialog);
			}
		}
	};
	const observer = new MutationObserver(records => {
		for (const record of records) {
			for (const node of record.addedNodes) {
				if (node instanceof Element) {
					decorate(node);
				}
			}
		}
	});
	observer.observe(document.body, { childList: true, subtree: true });
	decorate(document.body);
}
