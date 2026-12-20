import js from "@eslint/js";
import { defineConfig, globalIgnores } from "eslint/config";
import globals from "globals";
import ts from "typescript-eslint";

export default defineConfig(
	globalIgnores(["**/node_modules/", "**/dist/", "**/output/", "assets/", "audio/", "image/", "docs/"]),
	{
		files: ["src/**/*.ts", "vite.config.ts"],
		extends: [js.configs.recommended, ts.configs.recommended],
		languageOptions: {
			ecmaVersion: "latest",
			sourceType: "module",
		},
		rules: {
			"@typescript-eslint/no-explicit-any": "off",
			"@typescript-eslint/no-unused-vars": "off",
			"@typescript-eslint/no-unsafe-function-type": "off",
			"no-constant-condition": ["error", { checkLoops: false }],
			"no-irregular-whitespace": ["error", { skipStrings: true, skipTemplates: true }],
		},
	},
	{
		files: ["src/**/*.ts"],
		languageOptions: {
			globals: globals.browser,
		},
	},
	{
		files: ["eslint.config.js", "scripts/**/*.mjs", "site/**/*.js"],
		extends: [js.configs.recommended],
		languageOptions: {
			globals: { ...globals.node, ...globals.browser },
		},
	}
);
