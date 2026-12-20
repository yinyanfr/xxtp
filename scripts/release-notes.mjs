import { readFile, writeFile } from "node:fs/promises";

const pkg = JSON.parse(await readFile("package.json", "utf8"));
const info = JSON.parse(await readFile("info.json", "utf8"));
if (pkg.version !== info.version || !/^\d+\.\d+\.\d+$/.test(pkg.version)) {
	throw new Error("package.json 与 info.json 必须使用相同的正式版本号。");
}
const changelog = await readFile("CHANGELOG.md", "utf8");
const section = changelog.split(/^## /m).find(section => section.startsWith(`${pkg.version} — `));
if (!section) {
	throw new Error(`CHANGELOG.md 缺少 ${pkg.version} 的版本记录。`);
}
const body = section.slice(section.indexOf("\n") + 1).trim();
if (!body) {
	throw new Error("Release note 不能为空。");
}
const output = process.argv[2];
if (output) {
	await writeFile(output, `${body}\n`);
} else {
	console.log(body);
}
