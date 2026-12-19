import { bindings, defineConfig } from "cf/config";

type Target = {
	bucket: string;
	/** デプロイ先だけが持つ。ないものは cf dev で動かす環境 */
	domain?: string;
	name: string;
	originUrl: string;
	webUrl: string;
};

const local: Target = {
	bucket: "omojan-ugc-dev",
	name: "cdn",
	originUrl: "http://localhost:8080",
	webUrl: "http://localhost:5173",
};

/**
 * モードごとの環境。cf dev は development、--mode を付けないビルドは production、Vitest は test を渡す。
 * 本番を production ではなく prod にしているのは、--mode の付け忘れで本番が選ばれないようにするため
 */
const targets: Record<string, Target> = {
	development: local,
	prod: {
		bucket: "omojan-ugc-prod",
		domain: "cdn.omojan.com",
		name: "cdn-production",
		originUrl:
			"https://image-processor-prod-158363594746.asia-northeast1.run.app",
		webUrl: "https://omojan.com",
	},
	production: local,
	stg: {
		bucket: "omojan-ugc-stg",
		domain: "cdn-stg.omojan.com",
		name: "cdn-staging",
		originUrl:
			"https://image-processor-stg-158363594746.asia-northeast1.run.app",
		webUrl: "https://stg.omojan.com",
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
	const isLocal = target.domain === undefined;
	// cf dev は、ここで宣言したキーだけを .dev.vars からワーカーに渡す。
	// デプロイ先で宣言すると、未設定のシークレットがあるときデプロイが失敗するようになるので、宣言しない
	const devSecret = isLocal ? bindings.secret() : undefined;

	return {
		worker: {
			compatibilityDate: "2026-02-21",
			compatibilityFlags: ["nodejs_compat"],
			domains: target.domain ? [target.domain] : [],
			entrypoint: "src/index.ts",
			env: {
				COGNITO_CLIENT_ID: devSecret,
				COGNITO_USER_POOL_ID: devSecret,
				ORIGIN_URL: bindings.text(target.originUrl),
				R2: bindings.r2({
					// ローカル開発でもリモートのバケットに繋ぐ
					dev: isLocal ? { remote: true } : undefined,
					name: target.bucket,
				}),
				WEB_URL: bindings.text(target.webUrl),
			},
			name: target.name,
			observability: { enabled: true, issues: { enabled: true } },
		},
	};
});
