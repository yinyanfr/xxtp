import { readFile, writeFile } from "node:fs/promises";

// 仅在临时 CI checkout 中移除运行时 workspace 链接，保留其余锁定版本。
if (!process.env.CI) {
	throw new Error("此脚本只允许在 CI 的临时 checkout 中运行。");
}
const pkg = JSON.parse(await readFile("package.json", "utf8"));
delete pkg.dependencies.noname;
await writeFile("package.json", `${JSON.stringify(pkg, null, "\t")}\n`);
const lock = await readFile("pnpm-lock.yaml", "utf8");
const workspaceLink = / {4}dependencies:\n {6}noname:\n {8}specifier: workspace:\*\n {8}version: link:\.\.\/\.\.\/\.\.\/apps\/core\n/;
if (!workspaceLink.test(lock)) {
	throw new Error("未找到预期的 noname workspace 锁定项，请检查 CI 安装脚本。");
}
await writeFile("pnpm-lock.yaml", lock.replace(workspaceLink, ""));
const config = JSON.parse(await readFile("tsconfig.json", "utf8"));
delete config.extends;
config.compilerOptions = { ...config.compilerOptions, target: "ESNext", module: "ESNext", moduleResolution: "Bundler", strict: true };
await writeFile("tsconfig.json", `${JSON.stringify(config, null, "\t")}\n`);
