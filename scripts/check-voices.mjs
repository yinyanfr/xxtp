import { createHash } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";

const { records, revision } = JSON.parse(await readFile("src/voice-lines.json", "utf8"));
const retired = ["xxtp_guanyu_danxin_awaken_02", "xxtp_sunjian_yinghun_common_01", "xxtp_yuanshu_chengdi_awaken_02", "xxtp_lijue_guosi_langxi_common_02", "xxtp_lijue_guosi_xiongsuan_self_01"];
const added = ["xxtp_guanyu_yijue_chain_02", "xxtp_guanyu_yijue_special_01", "xxtp_guanyu_wusheng_common_03", "xxtp_guanyu_die_02", "xxtp_madai_qianxi_draw_01", "xxtp_madai_qianxi_heal_02", "xxtp_sunjian_yinghun_split_02", "xxtp_huaxiong_yaowu_disadvantage_02", "xxtp_yuanshu_yongsi_discard_02", "xxtp_yuanshu_die_02", "xxtp_lijue_guosi_xiongsuan_restore_self_langxi_01", "xxtp_lijue_guosi_xiongsuan_grant_self_luanwu_01"];
const ids = new Set(records.map(record => record.id));
if (records.length !== 98 || ids.size !== 98 || records.filter(record => record.reserve).length !== 3 || records.filter(record => record.segments.length === 2).length !== 7 || records.reduce((sum, record) => sum + record.segments.length, 0) !== 105) {
	throw new Error("正式语音数量、备用或双人对白结构不符。");
}
if (retired.some(id => ids.has(id)) || added.some(id => !ids.has(id))) {
	throw new Error("语音新增/退役清单不符。");
}
for (const record of records) {
	const expected = `audio/${revision}/${record.branch === "die" ? "die" : "skill"}/${record.id}.mp3`;
	if (record.file !== expected || !record.segments.every(segment => segment.text && segment.name && segment.speaker)) {
		throw new Error(`无效语音元数据：${record.id}`);
	}
	const hash = createHash("sha256")
		.update(await readFile(record.file))
		.digest("hex");
	if (hash !== record.sha256) throw new Error(`音频不匹配已批准成品：${record.id}`);
}
const files = (await readdir("audio", { recursive: true })).filter(file => file.endsWith(".mp3")).map(file => `audio/${file}`);
const expectedFiles = new Set(records.map(record => record.file));
if (files.length !== expectedFiles.size || files.some(file => !expectedFiles.has(file))) {
	throw new Error("正式 audio 目录含旧录音、未注册音频或缺失资源。");
}
console.log("语音完整性通过：98文件/98哈希，12新增/5退役，7双人/3备用/105片段。");
