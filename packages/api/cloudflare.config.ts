import { bindings, defineConfig, exports, triggers } from "cf/config";

type Target = {
	cdnWorker: string;
	crons?: string[];
	/** 開発環境では undefined */
	domain?: string;
	name: string;
	/** 開発環境では .dev.vars から読むので undefined */
	vars?: { ENV: string; WEB_URL: string };
};

/**
 * --mode で選ぶ環境。--mode を付けないときは development になる（vite.config.ts で既定値を変えている）
 */
const targets: Record<string, Target> = {
	development: { cdnWorker: "cdn", name: "api" },
	e2e: {
		cdnWorker: "cdn",
		name: "api-e2e",
		vars: { ENV: "e2e", WEB_URL: "http://localhost:5173" },
	},
	production: {
		cdnWorker: "cdn-production",
		// 2時間ごとにクリーンアップを実行
		crons: ["0 */2 * * *"],
		domain: "api.omojan.com",
		name: "api-production",
		vars: { ENV: "production", WEB_URL: "https://omojan.com" },
	},
	staging: {
		cdnWorker: "cdn-staging",
		domain: "api-stg.omojan.com",
		name: "api-staging",
		vars: { ENV: "staging", WEB_URL: "https://stg.omojan.com" },
	},
};

export default defineConfig((ctx) => {
	const target = targets[ctx.mode ?? "development"];
	// モードを打ち間違えたときはエラー
	if (!target) {
		throw new Error(`未知のモードです: ${ctx.mode}`);
	}
	// 開発環境は、ここで宣言したキーだけを .dev.vars（e2e は .dev.vars.e2e）からワーカーに渡す。
	// デプロイ先で宣言すると、未設定のシークレットがあるときデプロイが失敗するようになる
	const devSecret = target.domain ? undefined : bindings.secret();

	return {
		worker: {
			compatibilityDate: "2025-09-22",
			compatibilityFlags: ["nodejs_compat"],
			domains: target.domain ? [target.domain] : [],
			entrypoint: "src/index.ts",
			env: {
				CDN_WORKER: bindings.worker({ worker: target.cdnWorker }),
				COGNITO_CLIENT_ID: devSecret,
				COGNITO_USER_POOL_ID: devSecret,
				DATABASE_URL: devSecret,
				DISCORD_WEBHOOK_URL: devSecret,
				ENV: target.vars ? bindings.text(target.vars.ENV) : devSecret,
				GAME_DURABLE_OBJECT: bindings.durableObject({
					exportName: "GameDurableObject",
					worker: target.name,
				}),
				JWT_SECRET: devSecret,
				MATCHING_DURABLE_OBJECT: bindings.durableObject({
					exportName: "MatchingDurableObject",
					worker: target.name,
				}),
				TURSO_AUTH_TOKEN: devSecret,
				WEB_URL: target.vars ? bindings.text(target.vars.WEB_URL) : devSecret,
			},
			exports: {
				GameDurableObject: exports.durableObject({ storage: "sqlite" }),
				MatchingDurableObject: exports.durableObject({ storage: "sqlite" }),
			},
			name: target.name,
			observability: { enabled: true, issues: { enabled: true } },
			triggers: (target.crons ?? []).map((schedule) =>
				triggers.scheduled({ schedule }),
			),
		},
	};
});
