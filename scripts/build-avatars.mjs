import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
const manifest = JSON.parse(readFileSync(join(root, "assets/下限突破-对局头像-v1/avatar.json"), "utf8"));
const sourceRoot = join(root, manifest.source);
const outputRoot = join(root, "assets/下限突破-对局头像-v1/portraits");
mkdirSync(outputRoot, { recursive: true });
for (const character of manifest.characters) {
	if (!character.avatar || !character.crop) {
		continue;
	}
	const { x, y, width } = character.crop;
	const height = Math.round((width * 3) / 2);
	const source = join(sourceRoot, character.source.replace(/\.jpg$/, ".png"));
	execFileSync("magick", [source, "-crop", `${width}x${height}+${x}+${y}`, "+repage", "-filter", "Lanczos", "-resize", "1024x1536", "-strip", "-interlace", "Plane", "-sampling-factor", "4:2:0", "-quality", "88", join(outputRoot, character.avatar)], { stdio: "inherit" });
}
console.log(`已生成 ${manifest.characters.filter(character => character.avatar).length} 张对局头像 → ${outputRoot}`);
