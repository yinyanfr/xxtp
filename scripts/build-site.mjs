import { cp, mkdir, readFile, rm, writeFile, access } from "node:fs/promises";
import ts from "typescript";

// 只解析展示常量，不导入技能模块，不执行引擎或游戏结算代码。
async function literal(file, name) {
	const source = ts.createSourceFile(file, await readFile(file, "utf8"), ts.ScriptTarget.Latest, true);
	let value;
	function visit(node) {
		if (ts.isVariableDeclaration(node) && node.name.getText(source) === name) {
			value = decode(node.initializer);
		}
		ts.forEachChild(node, visit);
	}
	function decode(node) {
		if (ts.isStringLiteral(node)) return node.text;
		if (ts.isNumericLiteral(node)) return Number(node.text);
		if (ts.isArrayLiteralExpression(node)) return node.elements.map(decode);
		if (ts.isObjectLiteralExpression(node))
			return Object.fromEntries(
				node.properties.map(property => {
					if (!ts.isPropertyAssignment(property)) throw new Error("展示数据必须为字面量。");
					return [property.name.text, decode(property.initializer)];
				})
			);
		throw new Error(`${file}: ${name} 包含不支持的展示表达式。`);
	}
	visit(source);
	if (!value) throw new Error(`${file} 中未找到 ${name}`);
	return value;
}

const characters = await literal("src/characters.ts", "characterDefinitions");
const skills = await literal("src/skills.ts", "skillDescriptions");
const voices = await literal("src/audio.ts", "lines");
const content = JSON.parse(await readFile("site/content.json", "utf8"));
const info = JSON.parse(await readFile("info.json", "utf8"));
const originalRules = await readFile("assets/下限突破-规则集版.md", "utf8");
const balancePatch = await readFile("assets/下限突破-试玩平衡补丁-夏侯惇与小乔.md", "utf8");
const yaowuPatch = await readFile("assets/下限突破-试玩修复补丁-华雄耀武结算.md", "utf8");
const luanwuPatch = await readFile("assets/下限突破-试玩修正补丁-李傕郭汜AI与乱武次数.md", "utf8");
function between(text, start, end) {
	const from = text.indexOf(start);
	const to = text.indexOf(end, from + start.length);
	if (from < 0 || to < 0) throw new Error(`规则稿缺少预期章节：${start}`);
	return text.slice(from + start.length, to).trim();
}
const ruleSections = [...originalRules.matchAll(/^### \d+\. (.+)\n([\s\S]*?)(?=^#{2,3} |(?![\s\S]))/gm)];
if (ruleSections.length !== characters.length) throw new Error("规则稿武将章节数与源码不符。");
const overview = between(originalRules, "## 设计思路", "## 魏");
for (const [index, character] of characters.entries()) {
	const [heading, section] = [ruleSections[index][1], ruleSections[index][2]];
	if (!heading.includes(character.name)) throw new Error(`规则稿武将顺序不符：${character.name}`);
	let full = section.trim();
	if (character.id === "xxtp_xiahoudun") {
		const old = "若该伤害值大于1，或其当前手牌数大于你当前手牌数";
		if (!full.includes(old)) throw new Error("清俭旧稿条件发生变化，请复核补丁。");
		full = full.replace(old, "若该伤害值大于1");
	}
	if (character.id === "xxtp_xiaoqiao") full = between(balancePatch, "### 2.3 规则集", "### 2.4 状态及 UI 设计");
	if (character.id === "xxtp_huaxiong") {
		full = full.replace("以该次伤害结算后触发〖耀武〗时的当前体力值为准", "以原伤害的正常伤害后技能及子结算完成后的最新体力值为准");
		full += `\n\n${between(yaowuPatch, "### 2.1 耀武的完整结算时序", "## 3. 开发排查与修复要求")}`;
	}
	if (character.id === "xxtp_lijue_guosi") full += `\n\n${between(luanwuPatch, "### 4.1 已确认的设计规则", "### 4.2 实现排查与修复要求")}`;
	content.characters[character.id].fullRules = full;
}
for (const character of characters) {
	if (!content.characters[character.id] || character.skills.some(id => !skills[id])) throw new Error(`缺少 ${character.id} 的网站资料`);
	await access(`assets/下限突破-美术素材-v2/portraits/${character.portrait}`);
	const branches = voices[character.id.replace(/^xxtp_/, "")];
	if (!branches) throw new Error(`缺少 ${character.id} 的配音`);
	for (const [branch, texts] of Object.entries(branches)) {
		for (let i = 0; i < texts.length; i++) {
			await access(`audio/${branch === "die" ? "die" : "skill"}/${character.id}_${branch}_${String(i + 1).padStart(2, "0")}.mp3`);
		}
	}
}
await rm("dist/site", { recursive: true, force: true });
await mkdir("dist/site", { recursive: true });
for (const file of ["index.html", "style.css", "app.js"]) await cp(`site/${file}`, `dist/site/${file}`);
await cp("audio", "dist/site/audio", { recursive: true });
await cp("assets/下限突破-美术素材-v2/portraits", "dist/site/portraits", { recursive: true });
await cp("assets/下限突破-美术素材-v2/cover/cover.png", "dist/site/cover.png");
await cp("assets/下限突破-完整配音/LICENSE-NOTICE.md", "dist/site/AUDIO-LICENSE-NOTICE.md");
await cp("LICENSE", "dist/site/LICENSE");
await writeFile("dist/site/data.json", JSON.stringify({ characters, skills, voices, content, overview, version: info.version }));
await writeFile("dist/site/.nojekyll", "");
console.log(`网站生成完成：${characters.length} 名武将，${Object.values(voices).flatMap(Object.values).flat().length} 条语音 → dist/site/`);
