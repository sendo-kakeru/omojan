import { bindings, defineConfig } from "cf/config";

type Target = {
	apiUrl: string;
	domains: string[];
	name: string;
};

/**
 * --mode で選ぶ環境。--mode を付けないときは development になる（vite.config.ts で既定値を変えている）
 */
const targets: Record<string, Target> = {
	development: {
		apiUrl: "http://localhost:8787",
		domains: [],
		name: "web",
	},
	production: {
		apiUrl: "https://api.omojan.com",
		domains: ["omojan.com", "www.omojan.com"],
		name: "web-production",
	},
	staging: {
		apiUrl: "https://api-stg.omojan.com",
		domains: ["stg.omojan.com"],
		name: "web-staging",
	},
};

export default defineConfig((ctx) => {
	const target = targets[ctx.mode ?? "development"];
	// モードを打ち間違えたときはエラー
	if (!target) {
		throw new Error(`未知のモードです: ${ctx.mode}`);
	}

	return {
		worker: {
			compatibilityDate: "2025-09-22",
			compatibilityFlags: ["nodejs_compat"],
			domains: target.domains,
			entrypoint: "./workers/app.ts",
			env: {
				MAINTENANCE_MODE: bindings.text("false"),
				VITE_API_URL: bindings.text(target.apiUrl),
			},
			name: target.name,
			observability: { enabled: true, issues: { enabled: true } },
		},
	};
});
