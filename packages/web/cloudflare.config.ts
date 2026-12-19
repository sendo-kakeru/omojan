import { bindings, defineConfig } from "cf/config";

type Target = {
	apiUrl: string;
	domains: string[];
	name: string;
};

const local: Target = {
	apiUrl: "http://localhost:8787",
	domains: [],
	name: "web",
};

// --mode で選ぶ環境。ここにないモード（cf dev の development、--mode を付けないビルドの production）は local になる
const targets: Record<string, Target> = {
	prod: {
		apiUrl: "https://api.omojan.com",
		domains: ["omojan.com", "www.omojan.com"],
		name: "web-production",
	},
	stg: {
		apiUrl: "https://api-stg.omojan.com",
		domains: ["stg.omojan.com"],
		name: "web-staging",
	},
};

export default defineConfig((ctx) => {
	const target = targets[ctx.mode ?? ""] ?? local;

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
