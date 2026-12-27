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
const artwork = JSON.parse(await readFile("artwork.json", "utf8"));
// 当前规则已整合试玩修订；历史原稿与补丁仅用于追溯，不在构建时重复叠加。
const rules = await readFile("assets/下限突破-规则集版-v3.md", "utf8");
function between(text, start, end) {
	const from = text.indexOf(start);
	const to = text.indexOf(end, from + start.length);
	if (from < 0 || to < 0) throw new Error(`规则稿缺少预期章节：${start}`);
	return text.slice(from + start.length, to).trim();
}
const ruleSections = [...rules.matchAll(/^### \d+\. (.+)\n([\s\S]*?)(?=^#{2,3} |(?![\s\S]))/gm)];
if (ruleSections.length !== characters.length) throw new Error("规则稿武将章节数与源码不符。");
const titleNotes = await readFile(`${artwork.source}/下限突破-标题理念确认与美术资源更新说明.md`, "utf8");
const titleIntro = titleNotes.match(/^> (《下限突破》[^\n]+)$/m)?.[1];
if (!titleIntro) throw new Error("最终版说明缺少推荐扩展简介。");
// 仅替换历史标题解释，后续设计原则和规则通则保持原文。
const overview = between(rules, "## 设计思路", "## 魏").replace(/^[\s\S]*?\n\n/, `${titleIntro}\n\n`);
for (const [index, character] of characters.entries()) {
	const [heading, section] = [ruleSections[index][1], ruleSections[index][2]];
	if (!heading.includes(character.name)) throw new Error(`规则稿武将顺序不符：${character.name}`);
	// 李典后续联动补丁覆盖本角色详解，历史 v3 规则稿不改写。
	content.characters[character.id].fullRules = character.id === "xxtp_lidian" ? (await readFile("docs/lidian-xunxun.md", "utf8")).replace(/^# [^\n]+\n+/, "").trim() : section.trim();
}
const brochure = content.brochure;
if (!brochure || !brochure.kicker || !brochure.intro || !brochure.quote || !brochure.statement || !brochure.source || !Array.isArray(brochure.principles) || brochure.principles.length !== 3 || brochure.principles.some(item => !item.title || !item.body) || !Array.isArray(brochure.reference) || brochure.reference.length !== 5 || brochure.reference.some(item => !item.title || !item.body)) {
	throw new Error("缺少介绍书的标题理念、设计原则或版本资料。");
}
const voiceCount = Object.values(voices).flatMap(Object.values).flat().length;
const stats = [
	{ value: characters.length, label: "武将牌" },
	{ value: characters.reduce((sum, character) => sum + character.skills.length, 0), label: "初始技能" },
	{ value: voiceCount, label: "组配音文本" },
];
for (const character of characters) {
	if (!content.characters[character.id] || character.skills.some(id => !skills[id])) throw new Error(`缺少 ${character.id} 的网站资料`);
	const profile = content.characters[character.id].profile;
	if (!profile || !Array.isArray(profile.tags) || profile.tags.length < 1 || profile.tags.some(tag => !tag) || !profile.bio || !profile.art || !profile.design?.title || !profile.design?.body || !profile.source || !Array.isArray(profile.tips) || profile.tips.length < 1 || profile.tips.some(tip => !tip.includes("：")) || !profile.review) {
		throw new Error(`缺少 ${character.id} 的人物小传、立绘解读、设计解读或玩法建议`);
	}
	await access(`${artwork.source}/portraits/${character.portrait.replace(/\.webp$/, ".png")}`);
	await access(`${artwork.distribution}/portraits/${character.portrait}`);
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
for (const file of ["style.css", "app.js"]) await cp(`site/${file}`, `dist/site/${file}`);
// 图片使用独立美术修订路径，避免同一扩展版本下继续命中旧封面或立绘缓存。
await writeFile("dist/site/index.html", (await readFile("site/index.html", "utf8")).replace("./cover.webp", `./cover/${artwork.revision}/cover.webp`).replace("./app.js", `./app.js?art=${artwork.revision}`).replace("./style.css", `./style.css?art=${artwork.revision}`));
await cp("audio", "dist/site/audio", { recursive: true });
await cp(`${artwork.distribution}/portraits`, `dist/site/portraits/${artwork.revision}`, { recursive: true, filter: source => !source.endsWith(".DS_Store") });
await cp(`${artwork.distribution}/cover`, `dist/site/cover/${artwork.revision}`, { recursive: true, filter: source => !source.endsWith(".DS_Store") });
await cp("assets/下限突破-完整配音/LICENSE-NOTICE.md", "dist/site/AUDIO-LICENSE-NOTICE.md");
await cp("LICENSE", "dist/site/LICENSE");
await writeFile("dist/site/data.json", JSON.stringify({ characters, skills, voices, content, overview, stats, version: info.version, artRevision: artwork.revision }));
await writeFile("dist/site/.nojekyll", "");
console.log(`网站生成完成：${characters.length} 名武将，${stats[1].value} 个初始技能，${voiceCount} 条语音 → dist/site/`);
