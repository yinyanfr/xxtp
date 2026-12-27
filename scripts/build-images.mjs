import { execFileSync } from "node:child_process";
import { mkdirSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
const artwork = JSON.parse(readFileSync(join(root, "artwork.json"), "utf8"));
const outputRoot = join(root, artwork.distribution);
const jobs = [
	[join(root, artwork.source, "portraits"), join(outputRoot, "portraits")],
	[join(root, artwork.source, "cover"), join(outputRoot, "cover")],
	[join(root, "assets/下限突破-美术素材-v2/markers"), join(outputRoot, "markers")],
];
for (const [sourceDir, outputDir] of jobs) {
	mkdirSync(outputDir, { recursive: true });
	const files = readdirSync(sourceDir).filter(file => file.endsWith(".png"));
	for (const file of files) {
		execFileSync("magick", [join(sourceDir, file), "-strip", "-quality", "90", join(outputDir, file.replace(/\.png$/, ".webp"))], { stdio: "inherit" });
	}
	console.log(`已生成 ${files.length} 张发布 WebP → ${outputDir}`);
}
