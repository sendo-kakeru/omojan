import { bindings, defineConfig, exports, triggers } from "cf/config";

type Target = {
	cdnWorker: string;
	crons?: string[];
	/** デプロイ先だけが持つ。ないものは cf dev で動かす環境 */
	domain?: string;
	name: string;
	/** ローカル開発では .dev.vars から読むので持たない */
	vars?: { ENV: string; WEB_URL: string };
};

const local: Target = { cdnWorker: "cdn", name: "api" };

/**
 * モードごとの環境。cf dev は development、--mode を付けないビルドは production、Vitest は test を渡す。
 * 本番を production ではなく prod にしているのは、--mode の付け忘れで本番が選ばれないようにするため
 */
const targets: Record<string, Target> = {
	development: local,
	e2e: {
		cdnWorker: "cdn",
		name: "api-e2e",
		vars: { ENV: "e2e", WEB_URL: "http://localhost:5173" },
	},
	prod: {
		cdnWorker: "cdn-production",
		// 2時間ごとにクリーンアップを実行
		crons: ["0 */2 * * *"],
		domain: "api.omojan.com",
		name: "api-production",
		vars: { ENV: "production", WEB_URL: "https://omojan.com" },
	},
	production: local,
	stg: {
		cdnWorker: "cdn-staging",
		domain: "api-stg.omojan.com",
		name: "api-staging",
		vars: { ENV: "staging", WEB_URL: "https://stg.omojan.com" },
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
	// cf dev は、ここで宣言したキーだけを .dev.vars（e2e は .dev.vars.e2e）からワーカーに渡す。
	// デプロイ先で宣言すると、未設定のシークレットがあるときデプロイが失敗するようになるので、宣言しない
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
