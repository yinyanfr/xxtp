import info from "../info.json";
import voiceData from "./voice-lines.json";

/** 台词仅来自交付 lines.json 的 segments[].text；ID 显式保留，不按数组位置重编号。 */
function entries(character: string, branch: string) {
	return voiceData.records
		.filter(record => record.character === character && record.branch === branch)
		.map(record => ({
			...record,
			path: `ext:${info.name}/${record.file}`,
			text: `${record.reserve && !record.label.includes("备用") ? "【备用】" : ""}${record.label}：${record.segments.map(segment => `${record.segments.length > 1 ? `${segment.name}：` : ""}${segment.text}`).join(" / ")}`,
		}));
}

const skillBranches: Record<string, [character: string, branches: string[]][]> = {
	xxtp_xunxun: [["lidian", ["xunxun_common"]]],
	xxtp_wangxi: [["lidian", ["wangxi_share", "wangxi_bottom", "wangxi_common"]]],
	xxtp_ganglie: [["xiahoudun", ["ganglie_damage", "ganglie_discard", "ganglie_draw"]]],
	xxtp_qingjian: [["xiahoudun", ["qingjian_give", "qingjian_protect"]]],
	xxtp_luoyi: [["xuchu", ["luoyi_self", "luoyi_disarm", "luoyi_unrespondable"]]],
	xxtp_yijue: [["guanyu", ["yijue_convert", "yijue_chain", "yijue_special"]]],
	xxtp_danxin: [["guanyu", ["danxin_awaken"]]],
	xxtp_wusheng: [["guanyu", ["wusheng_common"]]],
	xxtp_paoxiao: [["zhangfei", ["paoxiao_chain", "paoxiao_drink"]]],
	xxtp_shijiu: [["zhangfei", ["shijiu_convert"]]],
	xxtp_mashu: [["madai", ["mashu_common"]]],
	xxtp_qianxi: [["madai", ["qianxi_set", "qianxi_draw", "qianxi_match", "qianxi_mismatch", "qianxi_heal"]]],
	xxtp_yinghun: [["sunjian", ["yinghun_draw", "yinghun_discard", "yinghun_split", "yinghun_common"]]],
	xxtp_tianxiang: [["xiaoqiao", ["tianxiang_prevent", "tianxiang_give", "tianxiang_after"]]],
	xxtp_hongyan: [["xiaoqiao", ["hongyan_common"]]],
	xxtp_piaoling: [["xiaoqiao", ["piaoling_lose_tianxiang2", "piaoling_lose_hongyan"]]],
	xxtp_fenming: [["chenwu_dongxi", ["fenming_common"]]],
	xxtp_duanxie: [["chenwu_dongxi", ["duanxie_common"]]],
	xxtp_yaowu: [["huaxiong", ["yaowu_attack", "yaowu_counter", "yaowu_disadvantage"]]],
	xxtp_shizhan: [["huaxiong", ["shizhan_common"]]],
	xxtp_duliang: [["yuanshu", ["duliang_common"]]],
	xxtp_yongsi: [["yuanshu", ["yongsi_draw", "yongsi_discard", "yongsi_lose_grain"]]],
	xxtp_chengdi: [["yuanshu", ["chengdi_awaken"]]],
	xxtp_benghuai: [["yuanshu", ["benghuai_common"]]],
	xxtp_langxi: [["lijue_guosi", ["langxi_common"]]],
	xxtp_xiongsuan: [["lijue_guosi", ["xiongsuan_other", "xiongsuan_restore_self", "xiongsuan_restore_self_langxi", "xiongsuan_restore_other", "xiongsuan_grant_self_luanwu", "xiongsuan_grant_luanwu"]]],
};

export const skillAudio = Object.fromEntries(Object.entries(skillBranches).map(([skill, groups]) => [skill, groups.flatMap(([character, branches]) => branches.flatMap(branch => entries(character, branch).map(({ path }) => path)))]));
export const audioFiles = voiceData.records.map(record => record.file);
export const audioTranslate = Object.fromEntries(voiceData.records.map(record => entries(record.character, record.branch).find(entry => entry.id === record.id)!).map(({ path, text, branch }) => [`#${path.slice(0, -4)}${branch === "die" ? ":die" : ""}`, text]));

/** 详情保留全部阵亡台词；对局中的觉醒分流在死亡事件内决定，不修改全局武将资料。 */
export function dieAudio(characterId: string): string[] {
	return entries(characterId.replace(/^xxtp_/, ""), "die").map(entry => entry.path);
}

/** 备用仅进入详情/网站，不进入自动播放池；池内使用显式 ID，以支持非连续槽位。 */
export const voicePools = Object.fromEntries([...new Set(voiceData.records.map(record => record.character))].map(character => [character, Object.fromEntries([...new Set(voiceData.records.filter(record => record.character === character).map(record => record.branch))].map(branch => [branch, entries(character, branch).filter(record => !record.reserve)]))]));

let playbackInstalled = false;

/** 仅管理本包人声叠加，沿用宿主音量/录像接口；不等待音频、不改写宿主播放方法。 */
export function installVoicePlayback(): void {
	if (playbackInstalled) {
		return;
	}
	playbackInstalled = true;
	let active: HTMLMediaElement | undefined;
	let priority = 0;
	document.addEventListener(
		"play",
		event => {
			const audio = event.target;
			if (!(audio instanceof HTMLMediaElement) || (!audio.src.includes(`extension/${encodeURIComponent(info.name)}/audio/`) && !audio.src.includes(`extension/${info.name}/audio/`))) {
				return;
			}
			const next = audio.src.includes("/die/") ? 3 : /_(?:yijue_special|danxin_awaken|piaoling_lose_|chengdi_awaken)/.test(audio.src) ? 2 : /_xiongsuan_(?:restore_|grant_)/.test(audio.src) ? 1 : 0;
			if (active && active !== audio && !active.paused && !active.ended) {
				if (next < priority || (next === priority && next < 2)) {
					audio.pause();
					audio.remove();
					return;
				}
				active.pause();
				active.remove();
			}
			active = audio;
			priority = next;
		},
		true
	);
}
