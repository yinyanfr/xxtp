import { get } from "noname";

export interface SkillOption {
	value: string;
	label: string;
}

/**
 * 使用宿主原生选择窗口呈现效果分支。选项对玩家显示完整文本，
 * AI 与规则只接收稳定语义值，不依赖控件顺序或索引。
 */
export async function chooseSkillOption(player: Player, options: SkillOption[], prompt: string, aiChoice: string, optional = false): Promise<string | undefined> {
	if (!options.length) {
		return undefined;
	}
	const cancel = { value: "cancel2", label: "取消" };
	const entries = optional ? [...options, cancel] : options.slice();
	const labels = entries.map(entry => entry.label);
	const values = entries.map(entry => entry.value);
	const fallback = optional ? cancel : options[0];
	const result = await player
		.chooseControl({
			controls: labels,
			dialogcontrol: true,
			prompt: `<span class="xxtp-choice-title">${prompt}</span>`,
			ai: () => {
				const event = get.event();
				const index = event.xxtp_values?.indexOf(event.xxtp_choice) ?? -1;
				return index >= 0 ? event.xxtp_labels[index] : event.xxtp_fallback_label;
			},
		})
		.set("xxtp_choice", aiChoice)
		.set("xxtp_values", values)
		.set("xxtp_labels", labels)
		.set("xxtp_fallback_label", fallback.label)
		.forResult();
	const index = labels.indexOf(result.control);
	return index >= 0 ? values[index] : fallback.value;
}
