import { lib } from "noname";
import info from "../info.json";
import artwork from "../artwork.json";
import { dieAudio } from "./audio";

interface CharacterDefinition {
	id: string;
	name: string;
	title: string;
	sex: "male" | "female";
	group: "wei" | "shu" | "wu" | "qun";
	hp: number;
	skills: string[];
	portrait: string;
	names?: string;
}

export const characterDefinitions: CharacterDefinition[] = [
	{ id: "xxtp_lidian", name: "李典", title: "忘私谋远", sex: "male", group: "wei", hp: 3, skills: ["xxtp_xunxun", "xxtp_wangxi"], portrait: "lidian.webp" },
	{ id: "xxtp_xiahoudun", name: "夏侯惇", title: "独目擎军", sex: "male", group: "wei", hp: 4, skills: ["xxtp_ganglie", "xxtp_qingjian"], portrait: "xiahou_dun.webp", names: "夏侯|惇" },
	{ id: "xxtp_xuchu", name: "许褚", title: "解甲鏖战", sex: "male", group: "wei", hp: 4, skills: ["xxtp_luoyi"], portrait: "xuchu.webp" },
	{ id: "xxtp_guanyu", name: "关羽", title: "过关斩将", sex: "male", group: "shu", hp: 4, skills: ["xxtp_yijue", "xxtp_danxin"], portrait: "guanyu.webp" },
	{ id: "xxtp_zhangfei", name: "张飞", title: "酒烈矛狂", sex: "male", group: "shu", hp: 4, skills: ["xxtp_paoxiao", "xxtp_shijiu"], portrait: "zhangfei.webp" },
	{ id: "xxtp_madai", name: "马岱", title: "藏锋伺隙", sex: "male", group: "shu", hp: 4, skills: ["xxtp_mashu", "xxtp_qianxi"], portrait: "madai.webp" },
	{ id: "xxtp_sunjian", name: "孙坚", title: "身当一面", sex: "male", group: "wu", hp: 4, skills: ["xxtp_yinghun"], portrait: "sunjian.webp" },
	{ id: "xxtp_xiaoqiao", name: "小乔", title: "暗香蚀骨", sex: "female", group: "wu", hp: 3, skills: ["xxtp_tianxiang", "xxtp_hongyan", "xxtp_piaoling"], portrait: "xiaoqiao.webp" },
	{ id: "xxtp_chenwu_dongxi", name: "陈武＆董袭", title: "死战连舟", sex: "male", group: "wu", hp: 4, skills: ["xxtp_fenming", "xxtp_duanxie"], portrait: "chenwu_dongxi.webp", names: "陈|武-董|袭" },
	{ id: "xxtp_huaxiong", name: "华雄", title: "一夫当关", sex: "male", group: "qun", hp: 6, skills: ["xxtp_yaowu", "xxtp_shizhan"], portrait: "huaxiong.webp" },
	{ id: "xxtp_yuanshu", name: "袁术", title: "淮南帝梦", sex: "male", group: "qun", hp: 3, skills: ["xxtp_duliang", "xxtp_yongsi", "xxtp_chengdi"], portrait: "yuanshu.webp" },
	{ id: "xxtp_lijue_guosi", name: "李傕＆郭汜", title: "双狼噬阙", sex: "male", group: "qun", hp: 4, skills: ["xxtp_langxi", "xxtp_xiongsuan"], portrait: "lijue_guosi.webp", names: "李|傕-郭|汜" },
];

export const portraitFiles = characterDefinitions.map(({ portrait }) => `image/xxtp/portraits/${artwork.revision}/${portrait}`);

const characterBases: Record<string, string> = {
	xxtp_lidian: "re_lidian",
	xxtp_xiahoudun: "xiahoudun",
	xxtp_xuchu: "xuzhu",
	xxtp_guanyu: "guanyu",
	xxtp_zhangfei: "zhangfei",
	xxtp_madai: "madai",
	xxtp_sunjian: "sunjian",
	xxtp_xiaoqiao: "xiaoqiao",
	xxtp_chenwu_dongxi: "chendong",
	xxtp_huaxiong: "huaxiong",
	xxtp_yuanshu: "yuanshu",
	xxtp_lijue_guosi: "liqueguosi",
};

/** 在扩展武将注册完成后追加同名版本，保留其他武将包已有的切换顺序。 */
export function registerCharacterReplacements(): void {
	for (const { id } of characterDefinitions) {
		const base = characterBases[id];
		const key = Object.keys(lib.characterReplace).find(key => key === base || lib.characterReplace[key].includes(base)) ?? base;
		const replacements = (lib.characterReplace[key] ??= [base]);
		if (!replacements.includes(id)) {
			replacements.push(id);
		}
	}
}

/** 创建独立的武将包配置，避免引擎注册时改动原始定义。 */
export function createCharacterPack(): NonNullable<PackageData["character"]> & { connect: boolean } {
	return {
		connect: true,
		character: Object.fromEntries(
			characterDefinitions.map(({ id, sex, group, hp, skills, portrait, names }) => [
				id,
				new lib.element.Character({
					sex,
					group,
					hp,
					skills: [...skills],
					img: `extension/${info.name}/image/xxtp/portraits/${artwork.revision}/${portrait}`,
					dieAudios: dieAudio(id),
					...(names ? { names } : {}),
				}),
			])
		),
		characterTitle: Object.fromEntries(characterDefinitions.map(({ id, title }) => [id, title])),
		characterSort: {
			[info.name]: Object.fromEntries(["wei", "shu", "wu", "qun"].map(group => [`xxtp_${group}`, characterDefinitions.filter(character => character.group === group).map(({ id }) => id)])),
		},
		translate: {
			[info.name]: info.name,
			xxtp_wei: "下限突破·魏",
			xxtp_shu: "下限突破·蜀",
			xxtp_wu: "下限突破·吴",
			xxtp_qun: "下限突破·群",
			...Object.fromEntries(
				characterDefinitions.flatMap(({ id, name }) => [
					[id, `下${name}`],
					[`${id}_prefix`, "下"],
				])
			),
		},
	};
}
