import { weiSkills } from "./wei";
import { shuSkills } from "./shu";
import { wuSkills } from "./wu";
import { qunSkills } from "./qun";
import { runtimeSkills } from "./runtime";
import { installSkillAI } from "./ai";
import { audioTranslate, skillAudio, voiceSkills } from "./audio";

// 当前展示与结算依据 v3 及李典联动补丁；原稿和试玩补丁保留用于追溯。
const skillDescriptions = {
	xxtp_xunxun: {
		name: "恂恂",
		description: "摸牌阶段，你可以放弃摸牌，改为观看牌堆顶的四张牌，获得其中至多两张牌，将其余牌以任意顺序置于牌堆底。若你于此阶段以此法未获得牌，结束阶段开始时，你可以再次执行上述观看及分配牌的效果，或选择一名其他角色，对其执行一次〖忘隙〗的效果。",
	},
	xxtp_wangxi: {
		name: "忘隙",
		description: "当你对一名其他角色造成或受到其造成的伤害后，若双方均存活，对于每1点伤害，你可以选择一项：①摸两张牌，然后交给其一张牌；②令其获得牌堆底的两张牌。",
	},
	xxtp_ganglie: {
		name: "刚烈",
		description: "当你受到伤害后，对于每1点伤害，若有存活的伤害来源，你可以对其造成1点伤害或弃置其一张牌；否则，你摸两张牌。",
	},
	xxtp_qingjian: {
		name: "清俭",
		description: "当你于摸牌阶段外获得牌后，你可以将任意数量的手牌交给一名其他角色。其他角色即将受到伤害时，若伤害值大于1，你可以代替其受到此伤害。",
	},
	xxtp_luoyi: {
		name: "裸衣",
		description: "当你使用【杀】或【决斗】指定一名角色为目标后，你可以弃置你或其的一张牌，若如此做，若你的手牌数或装备牌数少于其对应数量，此牌在结算该角色时的基础伤害值+1；若两项均满足，则此牌对其的结算不可被响应。",
	},
	xxtp_yijue: {
		name: "义绝",
		description: "你可以将一张牌当【杀】使用或打出；你使用【杀】没有数量限制，你使用黑色【杀】没有距离限制。",
	},
	xxtp_danxin: {
		name: "丹心",
		description: "觉醒技，出牌阶段结束时，若你于此阶段使用过至少两张黑色【杀】，你增加1点体力上限，回复1点体力或摸两张牌，失去〖义绝〗，获得〖马术〗和〖武圣〗（2019版）。",
	},
	xxtp_paoxiao: {
		name: "咆哮",
		description: "锁定技，你使用【杀】无次数限制；若你未处于【酒】的效果下，你使用【酒】无次数限制。你处于【酒】的效果下时，你的所有手牌均视为【杀】。你使用的【杀】被抵消后，你视为使用一张【酒】。",
	},
	xxtp_shijiu: {
		name: "嗜酒",
		description: "出牌阶段限一次，你可以将一张锦囊牌当【酒】使用。",
	},
	xxtp_mashu: {
		name: "马术",
		description: "锁定技，你计算与其他角色的距离-1。",
	},
	xxtp_qianxi: {
		name: "潜袭",
		description: "出牌阶段开始时，你可以摸一张牌，然后选择至多两名没有“潜袭”牌的其他角色，各将一张手牌背面朝上置于其武将牌上，称为“潜袭”。有“潜袭”牌的角色于其回合外使用或打出有颜色的牌时，你可以展示并移去其“潜袭”牌。若两牌颜色相同，则此牌无效，且该角色本回合内不能使用或打出同色牌；否则，当此牌因使用或打出置入弃牌堆后，你获得之。有“潜袭”牌的角色回复体力后，你可以移去其“潜袭”牌，然后若此时为你的回合内，你摸两张牌，否则你摸一张牌。",
	},
	xxtp_yinghun: {
		name: "英魂",
		description: "准备阶段开始时，若你已受伤，你可以选择一项：①令一名角色摸X张牌，然后令一名角色弃置一张牌；②令一名角色摸一张牌，然后令一名角色弃置X张牌。你须事先指定摸牌与弃牌的角色（可为同一角色）。X为发动时你已损失的体力值；若两名角色不同，则X-1。",
	},
	xxtp_tianxiang: {
		name: "天香",
		description: "①当你受到伤害时，你可以弃置一张红桃牌，防止此伤害。②当你弃置牌后，你可以将其中一张在弃置前为红桃的牌交给一名其他角色。此回合结束后，因〖天香〗的此项效果获得过牌的角色各失去1点体力。",
	},
	xxtp_hongyan: {
		name: "红颜",
		description: "锁定技，你的黑桃牌均视为红桃牌。",
	},
	xxtp_piaoling: {
		name: "飘零",
		description: "觉醒技，准备阶段开始时，若所有其他存活角色均曾因你〖天香〗的第二项效果获得牌，你增加1点体力上限，回复1点体力或摸两张牌，然后须选择一项：①令〖天香〗失去第二项效果；②失去〖红颜〗。",
	},
	xxtp_fenming: {
		name: "奋命",
		description: "出牌阶段限一次，你可以视为使用一张不能被响应的【铁索连环】，然后若你不是此牌的目标，你进入连环状态。",
	},
	xxtp_duanxie: {
		name: "断绁",
		description: "结束阶段开始时，你可以弃置所有处于连环状态的角色各一张牌。",
	},
	xxtp_yaowu: {
		name: "耀武",
		description: "锁定技，当你非因此技能造成或受到伤害后，若伤害来源与受伤角色均存活且体力值不同，体力值较大的角色对体力值较小的角色造成1点伤害。",
	},
	xxtp_shizhan: {
		name: "势斩",
		description: "出牌阶段限一次，你可以令一名其他角色视为对你使用一张【决斗】。",
	},
	xxtp_duliang: {
		name: "督粮",
		description: "一名其他角色的摸牌阶段开始时，你可以令其少摸一张牌，然后将牌堆顶的一张牌背面朝上置于你的武将牌上，称为“粮”。",
	},
	xxtp_yongsi: {
		name: "庸肆",
		description: "锁定技，摸牌阶段，你额外摸X张牌；弃牌阶段开始时，你弃置X张牌（X为“粮”的数量）。一名其他角色对你造成伤害后，其随机获得一张“粮”。",
	},
	xxtp_chengdi: {
		name: "称帝",
		description: "觉醒技，准备阶段开始时，若你的“粮”数量多于场上势力数，你获得所有的“粮”，失去〖督粮〗和〖庸肆〗，增加X点体力上限，回复X点体力，并获得〖崩坏〗（X为场上势力数）。",
	},
	xxtp_langxi: {
		name: "狼袭",
		description: "限定技，准备阶段，你可以对一名其他角色造成2点伤害。",
	},
	xxtp_xiongsuan: {
		name: "凶算",
		description: "限定技，出牌阶段，你可以对一名角色造成1点伤害，然后摸三张牌并选择一项可执行的效果：①选择该角色的一项已发动过的限定技，本回合结束后令其视为未发动过；②本回合结束后令该角色获得〖乱武〗。",
	},
	xxtp_wusheng: {
		name: "武圣",
		description: "你可以将一张红色牌当【杀】使用或打出；你使用方片【杀】无距离限制。",
	},
	xxtp_benghuai: {
		name: "崩坏",
		description: "锁定技，结束阶段，若你的体力值不为全场最小，你选择一项：失去1点体力；或减1点体力上限。",
	},
	xxtp_luanwu: {
		name: "乱武",
		description: "限定技，出牌阶段，你可以令所有其他角色依次对与其距离最小的另一名角色使用一张【杀】，否则失去1点体力。",
	},
};

const helperNames = {
	xxtp_xunxun_end: "xxtp_xunxun",
	xxtp_qingjian_guard: "xxtp_qingjian",
	xxtp_paoxiao_drink: "xxtp_paoxiao",
	xxtp_qianxi_intercept: "xxtp_qianxi",
	xxtp_qianxi_heal: "xxtp_qianxi",
	xxtp_tianxiang_give: "xxtp_tianxiang",
	xxtp_yongsi_rob: "xxtp_yongsi",
};

/** 注册十二名武将的技能、独立引用技能、AI 及隐藏规则辅助技能。 */
export function createSkillPack(): NonNullable<PackageData["skill"]> {
	const skills = { ...weiSkills, ...shuSkills, ...wuSkills, ...qunSkills, ...runtimeSkills, ...voiceSkills };
	installSkillAI(skills);
	return {
		// 详情页读取 audio 元数据展示台词；游戏内仍由 playVoice 按真实分支精确播放。
		// logSkill 传入任意参数时 logAudio 返回 false，避免宿主再随机播放一份。
		skill: Object.fromEntries(
			Object.entries(skills).map(([id, skill]) => [
				id,
				{
					...skill,
					audio: skillAudio[id]?.length ? skillAudio[id] : false,
					...(skillAudio[id]?.length ? { logAudio: () => false } : {}),
				},
			])
		),
		translate: Object.fromEntries([
			...Object.entries(audioTranslate),
			...Object.entries(helperNames).map(([helper, base]) => [helper, skillDescriptions[base as keyof typeof skillDescriptions].name]),
			["xxtp_qianxi_mark", "潜袭"],
			["xxtp_qianxi_block", "潜袭·封色"],
			["xxtp_tianxiang_history", "天香·历史受赠"],
			["xxtp_tianxiang_pending", "天香·待失血"],
			...Object.entries(skillDescriptions).flatMap(([id, { name, description }]) => [
				[id, name],
				[`${id}_info`, description],
			]),
		]),
	};
}

/** 天香第二项永久失去时，实际提示与合法性保持一致。 */
export const dynamicTranslate = {
	xxtp_tianxiang(player: Player): string {
		if (player.storage.xxtp_piaoling_choice === "give") {
			return "当你受到伤害时，你可以弃置一张红桃牌，防止此伤害。<br>〖飘零〗：已永久失去第二项效果。";
		}
		return skillDescriptions.xxtp_tianxiang.description;
	},
};
