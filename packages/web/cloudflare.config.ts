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

/**
 * モードごとの環境。react-router dev は development、--mode を付けないビルドは production、Vitest は test を渡す。
 * 本番を production ではなく prod にしているのは、--mode の付け忘れで本番が選ばれないようにするため
 */
const targets: Record<string, Target> = {
	development: local,
	prod: {
		apiUrl: "https://api.omojan.com",
		domains: ["omojan.com", "www.omojan.com"],
		name: "web-production",
	},
	production: local,
	stg: {
		apiUrl: "https://api-stg.omojan.com",
		domains: ["stg.omojan.com"],
		name: "web-staging",
	},
	test: local,
};

export default defineConfig((ctx) => {
	// モードを渡さないツールは、ローカル用の設定で動かす
	const target = ctx.mode === undefined ? local : targets[ctx.mode];
	// モードを打ち間違えたときに、ローカル用の設定がデプロイされないようにする（wrangler も未知の --env をエラーにしていた）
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
