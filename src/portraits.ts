import info from "../info.json";
import artwork from "../artwork.json";
import avatars from "../assets/下限突破-对局头像-v1/avatar.json";

/** 只替换对局座位头像的派生图；选将、详情与网站继续使用 lib.character.img 指向的完整立绘。 */
export function portraitStyles(assetURL: string): string {
	const selectors = (source: string) => [`#arena .player > .avatar[style*="/image/xxtp/portraits/${artwork.revision}/${source}"]`, `#arena .player > .avatar2[style*="/image/xxtp/portraits/${artwork.revision}/${source}"]`, `#window .player > .avatar[style*="/image/xxtp/portraits/${artwork.revision}/${source}"]`, `#window .player > .avatar2[style*="/image/xxtp/portraits/${artwork.revision}/${source}"]`, `#me > .fakeme.avatar[style*="/image/xxtp/portraits/${artwork.revision}/${source}"]`];
	const rules: string[] = [];
	for (const character of avatars.characters) {
		const targets = selectors(character.source);
		const declarations = [`background-position: ${character.position} !important`];
		if (character.avatar) {
			declarations.unshift(`background-image: url("${assetURL}extension/${info.name}/image/xxtp/avatars/${avatars.revision}/${character.avatar}") !important`, "background-size: cover !important");
		}
		rules.push(`${targets.join(",\n")} {\n\t${declarations.join(";\n\t")};\n}`);
		if (["chenwu_dongxi.webp", "lijue_guosi.webp"].includes(character.source)) {
			rules.push(`${targets.map(target => target.replace(".player > ", ".player.fullskin2 > ")).join(",\n")} {\n\tbackground-position: center top !important;\n\tbackground-size: 100% auto !important;\n\tbackground-repeat: no-repeat !important;\n}`);
		}
	}
	return rules.join("\n");
}
