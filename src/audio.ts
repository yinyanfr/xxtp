import { _status, game, lib } from "noname";
import info from "../info.json";

// 制作逻辑名保持稳定；每个分支内的顺序对应原文件的两位编号，不推断文件系统顺序。
const lines: Record<string, Record<string, string[]>> = {
	lidian: {
		xunxun_common: ["谋定而动，未为迟也。", "眼前之利，不必尽取。"],
		wangxi_share: ["今日同袍，何论旧怨？"],
		wangxi_bottom: ["此物正合君用，且收下吧。"],
		wangxi_common: ["私怨事小，军务事大。"],
		die: ["诸君……勿以我为念。"],
	},
	xiahoudun: {
		ganglie_damage: ["伤我一分，便还你一分！"],
		ganglie_discard: ["想全身而退？没那么容易！"],
		ganglie_draw: ["这点伤，还折不了我的锐气！"],
		qingjian_give: ["军中所得，自当分与众人。", "我用不着这些，拿去吧！"],
		qingjian_protect: ["退下！这一阵由我来挡！", "有我在，何须你赴死！"],
		die: ["众将莫乱……守住阵脚！"],
	},
	xuchu: {
		luoyi_self: ["卸了这身累赘，再与你战！", "一身筋骨，便是我的兵甲！"],
		luoyi_disarm: ["去了你的兵刃，看你还有几分本事！"],
		luoyi_unrespondable: ["莫躲！与我堂堂正正战上一场！"],
		die: ["这双手……竟也握不住刀了。"],
	},
	guanyu: {
		yijue_convert: ["拦路者，且试关某之刀！", "去意已决，休得阻拦！"],
		yijue_chain: ["纵有千军，关某亦当往之！"],
		danxin_awaken: ["曹公之恩已报，兄长之约未忘。", "此去不求封侯，只为践昔日之诺。"],
		wusheng_common: ["刀锋所向，不负此心！", "关某征战半生，岂惧强敌？"],
		die: ["兄长……此番，不能相见了。"],
	},
	zhangfei: {
		paoxiao_chain: ["还没打够！再来！", "一个不够，便再来几个！"],
		paoxiao_drink: ["躲得好！待俺再饮一口！", "好小子！倒有几分本事！"],
		shijiu_convert: ["这些弯弯绕绕，哪有酒来得痛快！", "且饮此杯，再论胜负！"],
		die: ["酒尚未尽……怎就没了力气……"],
	},
	madai: {
		qianxi_set: ["且按兵不动，静候其隙。", "留一着暗棋，日后自有用处。"],
		qianxi_match: ["等的便是这一刻！"],
		qianxi_mismatch: ["虽未得手，亦非空返。"],
		qianxi_heal: ["敌既休整，我亦当有所准备。"],
		mashu_common: ["轻骑疾进，莫惊敌阵。"],
		die: ["伏兵未动……可惜……"],
	},
	sunjian: {
		yinghun_draw: ["取我军资，继我战志！"],
		yinghun_discard: ["今日便叫你折兵损甲！"],
		yinghun_split: ["赏罚有序，各有所当！"],
		yinghun_common: ["只要江东儿郎尚在，此战便未结束！", "我虽负伤，三军不可失锐！"],
		die: ["江东基业……便托付于你们了。"],
	},
	xiaoqiao: {
		tianxiang_prevent: ["花可折，人不可欺。", "何苦对我如此相逼？"],
		tianxiang_give: ["这一枝，便赠予君了。", "收下吧，莫要辜负我的心意。"],
		tianxiang_after: ["花期已过，余香犹在。"],
		hongyan_common: ["世间颜色，又岂止一种？", "纵是浓墨，亦可点染春色。"],
		piaoling_lose_tianxiang2: ["花已赠尽，此后便留香自守吧。"],
		piaoling_lose_hongyan: ["容色何足惜？此心不可欺。"],
		die: ["江南春尽……花亦随风……"],
	},
	chenwu_dongxi: {
		fenming_common: ["陈武：诸船相接，随我冲阵！", "董袭：今日便与诸君共进退！", "陈武、董袭合声：舟在，人在！"],
		duanxie_common: ["陈武：既入此阵，休想抽身！", "董袭：斩缆破阵，不留退路！", "陈武：可敢随我死战？ 董袭：有何不敢！"],
		die: ["陈武：我先行一步…… 董袭：吾亦不退！"],
	},
	huaxiong: {
		yaowu_attack: ["就这点本事，也敢来叫阵？", "还有谁，要领教本将的厉害？"],
		yaowu_counter: ["这一刀，倒替我醒了醒神！", "再让你三分，又有何妨？"],
		yaowu_disadvantage: ["休得欺人太甚！"],
		shizhan_common: ["城下诸将，可有敢与我一战者？", "来！让本将看看你的能耐！"],
		die: ["关前诸将……竟真有此等人物……"],
	},
	yuanshu: {
		duliang_common: ["各部粮秣，先缴一成于我。", "兵马未动，粮饷岂可不备？"],
		yongsi_draw: ["淮南富庶，何物不有？", "天下之财，皆可为我所用！"],
		yongsi_discard: ["这些微末之物，舍了便是。"],
		yongsi_lose_grain: ["连我的军粮也敢染指！"],
		chengdi_awaken: ["粮足兵盛，天命岂在他人？", "传令百官，今日立国！"],
		benghuai_common: ["偌大基业，怎会落得如此田地？", "军粮呢？朕的军粮呢！"],
		die: ["帝业未成……竟至于此……"],
	},
	lijue_guosi: {
		langxi_common: ["李傕：趁其不备，杀入阵中！", "郭汜：今夜便叫他不得安宁！"],
		xiongsuan_self: ["李傕：舍几分血肉，换一场富贵！"],
		xiongsuan_other: ["郭汜：借你一点血，成我一桩大事。"],
		xiongsuan_restore_self: ["李傕：本钱尚在。 郭汜：那便再赌一回！"],
		xiongsuan_restore_other: ["李傕：你的刀，不该就此入鞘。"],
		xiongsuan_grant_luanwu: ["郭汜：给他一把刀，让这天下再乱上几分！"],
		die: ["李傕：你的人马呢？ 郭汜：……早散尽了。"],
	},
};

function entries(character: string, branch: string) {
	return (lines[character]?.[branch] ?? []).map((text, index) => {
		const id = `xxtp_${character}_${branch}_${String(index + 1).padStart(2, "0")}`;
		const file = `audio/${branch === "die" ? "die" : "skill"}/${id}.mp3`;
		return { file, path: `ext:${info.name}/${file}`, text };
	});
}

// 只把公开技能、已验收分支与实际录音对应；详情文本和游戏内音频共用同一路径。
const skillBranches: Record<string, [character: string, branches: string[]][]> = {
	xxtp_xunxun: [["lidian", ["xunxun_common"]]],
	xxtp_wangxi: [["lidian", ["wangxi_share", "wangxi_bottom", "wangxi_common"]]],
	xxtp_ganglie: [["xiahoudun", ["ganglie_damage", "ganglie_discard", "ganglie_draw"]]],
	xxtp_qingjian: [["xiahoudun", ["qingjian_give", "qingjian_protect"]]],
	xxtp_luoyi: [["xuchu", ["luoyi_self", "luoyi_disarm", "luoyi_unrespondable"]]],
	xxtp_yijue: [["guanyu", ["yijue_convert", "yijue_chain"]]],
	xxtp_danxin: [["guanyu", ["danxin_awaken"]]],
	xxtp_wusheng: [["guanyu", ["wusheng_common"]]],
	xxtp_paoxiao: [["zhangfei", ["paoxiao_chain", "paoxiao_drink"]]],
	xxtp_shijiu: [["zhangfei", ["shijiu_convert"]]],
	xxtp_mashu: [["madai", ["mashu_common"]]],
	xxtp_qianxi: [["madai", ["qianxi_set", "qianxi_match", "qianxi_mismatch", "qianxi_heal"]]],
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
	xxtp_xiongsuan: [["lijue_guosi", ["xiongsuan_self", "xiongsuan_other", "xiongsuan_restore_self", "xiongsuan_restore_other", "xiongsuan_grant_luanwu"]]],
};

export const skillAudio = Object.fromEntries(Object.entries(skillBranches).map(([skill, groups]) => [skill, groups.flatMap(([character, branches]) => branches.flatMap(branch => entries(character, branch).map(({ path }) => path)))]));

export const audioFiles = Object.entries(lines).flatMap(([character, branches]) => Object.keys(branches).flatMap(branch => entries(character, branch).map(entry => entry.file)));
export const audioTranslate = Object.fromEntries(Object.entries(lines).flatMap(([character, branches]) => Object.keys(branches).flatMap(branch => entries(character, branch).map(({ path, text }) => [`#${path.slice(0, -4)}${branch === "die" ? ":die" : ""}`, text]))));

/** 按角色注册 ID 映射单个完整阵亡片段，双将不拆成两个阵亡事件。 */
export function dieAudio(characterId: string): string[] {
	return entries(characterId.replace(/^xxtp_/, ""), "die").map(entry => entry.path);
}

const dispatched = new WeakMap<object, Set<string>>();

/** 仅供已确认的公开结算调用；同一事件/分支去重，随机结果一次选定后交给引擎广播及录像。 */
export function playVoice(player: Player, character: string, branch: string | string[], event: object): void {
	if (_status.video || !player.isIn() || ![player.name, player.name1, player.name2].includes(`xxtp_${character}`)) {
		return;
	}
	const branches = Array.isArray(branch) ? branch : [branch];
	const key = `${character}:${branches.join("|")}`;
	const seen = dispatched.get(event) ?? new Set<string>();
	if (seen.has(key)) {
		return;
	}
	seen.add(key);
	dispatched.set(event, seen);
	const pool = branches.flatMap(branch => entries(character, branch));
	if (!pool.length) {
		return;
	}
	const { path } = pool[Math.floor(Math.random() * pool.length)];
	game.trySkillAudio("xxtp_voice", player, true, false, { audio: path });
}

/** 仅管理本包人声的叠加，不等待音频、不改写本体播放方法；回放使用引擎记录的完整路径。 */
let playbackInstalled = false;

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
			const next = audio.src.includes("/die/") ? 3 : /_(?:danxin_awaken|piaoling_lose_|chengdi_awaken)/.test(audio.src) ? 2 : /_xiongsuan_(?:restore_|grant_)/.test(audio.src) ? 1 : 0;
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

/** 转化牌与连续出杀必须在真实用牌/打出事件中判定，不在 mod 或 AI 查询中发声。 */
export const voiceSkills: Record<string, any> = {
	xxtp_voice_cards: {
		playVoice,
		trigger: { player: ["useCard", "respond"] },
		forced: true,
		silent: true,
		popup: false,
		firstDo: true,
		filter: event => ["sha", "jiu"].includes(event.card?.name),
		async content(event, trigger, player) {
			const owner = trigger.player;
			const phase = trigger.getParent("phaseUse", true);
			const repeated = trigger.name === "useCard" && phase?.player === owner && owner.getHistory("useCard", used => used !== trigger && used.card.name === "sha" && used.getParent("phaseUse", true) === phase).length > 0;
			if (trigger.card.name === "sha") {
				if (owner.hasSkill("xxtp_yijue") && repeated) {
					playVoice(owner, "guanyu", "yijue_chain", trigger);
				} else if (trigger.skill === "xxtp_yijue") {
					playVoice(owner, "guanyu", "yijue_convert", trigger);
				} else if (trigger.skill === "xxtp_wusheng") {
					playVoice(owner, "guanyu", "wusheng_common", trigger);
				}
				if (owner.hasSkill("xxtp_paoxiao") && repeated) {
					playVoice(owner, "zhangfei", "paoxiao_chain", trigger);
				}
			} else if (trigger.skill === "xxtp_shijiu") {
				playVoice(owner, "zhangfei", "shijiu_convert", trigger);
			} else if (trigger.getParent("xxtp_paoxiao_drink", true)) {
				playVoice(owner, "zhangfei", "paoxiao_drink", trigger);
			}
		},
	},
};
