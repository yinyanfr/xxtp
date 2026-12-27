import { execFileSync } from "node:child_process";
import { mkdirSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
const artwork = JSON.parse(readFileSync(join(root, "artwork.json"), "utf8"));
const sourceRoot = join(root, artwork.source);
const outputRoot = join(root, artwork.distribution);
for (const folder of ["portraits", "cover"]) {
	mkdirSync(join(outputRoot, folder), { recursive: true });
	const files = readdirSync(join(sourceRoot, folder)).filter(file => file.endsWith(".png"));
	for (const file of files) {
		const output = join(outputRoot, folder, file.replace(/\.png$/, ".jpg"));
		execFileSync("magick", [join(sourceRoot, folder, file), "-strip", "-interlace", "Plane", "-sampling-factor", "4:2:0", "-quality", "88", output], { stdio: "inherit" });
	}
	console.log(`已生成 ${files.length} 张发布 JPG → ${join(outputRoot, folder)}`);
}
