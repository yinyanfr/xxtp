import { defineConfig, type PluginOption } from "vite";
import { viteStaticCopy } from "vite-plugin-static-copy";
import info from "./info.json";
import artwork from "./artwork.json";

export default defineConfig(({ mode }) => ({
	// 发布 CI 只转译扩展，不解析本体的类型配置；运行时仍由本体提供 noname。
	esbuild: {
		tsconfigRaw: { compilerOptions: { target: "ESNext", useDefineForClassFields: true } },
	},
	define: {
		"process.env.NODE_ENV": JSON.stringify(mode),
	},
	plugins: [
		viteStaticCopy({
			targets: [
				{ src: "audio", dest: "" },
				{ src: "image", dest: "" },
				{ src: `${artwork.distribution}/portraits/*.webp`, dest: `image/xxtp/portraits/${artwork.revision}` },
				{ src: "assets/下限突破-对局头像-v1/portraits/*.webp", dest: "image/xxtp/avatars/v1" },
				{ src: `${artwork.distribution}/cover/*.webp`, dest: `image/xxtp/cover/${artwork.revision}` },
				{ src: `${artwork.distribution}/markers/*.webp`, dest: "image/xxtp/markers" },
				{ src: "info.json", dest: "" },
				{ src: "CHANGELOG.md", dest: "" },
				{ src: "assets/下限突破-完整配音/LICENSE-NOTICE.md", dest: "", rename: "AUDIO-LICENSE-NOTICE.md" },
				{ src: "LICENSE", dest: "" },
			],
		}) as PluginOption,
	],
	build: {
		sourcemap: true,
		minify: false,
		lib: {
			entry: {
				extension: "src/index.ts",
			},
			formats: ["es"],
		},
		outDir: `../../../apps/core/extension/${info.name}`,
		emptyOutDir: true,
		rollupOptions: {
			preserveEntrySignatures: "strict",
			external: ["noname"],
			output: {
				preserveModules: true,
				preserveModulesRoot: "./",
				entryFileNames: "[name].js",
				chunkFileNames: "[name].js",
				assetFileNames: "[name][extname]",
			},
		},
	},
}));
