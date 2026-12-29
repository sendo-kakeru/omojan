import { bindings, defineConfig } from "cf/config";

type Target = {
	bucket: string;
	/** 開発環境では undefined */
	domain?: string;
	name: string;
	originUrl: string;
	webUrl: string;
};

/**
 * --mode で選ぶ環境。--mode を付けないときは development になる（vite.config.ts で既定値を変えている）
 */
const targets: Record<string, Target> = {
	development: {
		bucket: "omojan-ugc-dev",
		name: "cdn",
		originUrl: "http://localhost:8080",
		webUrl: "http://localhost:5173",
	},
	production: {
		bucket: "omojan-ugc-prod",
		domain: "cdn.omojan.com",
		name: "cdn-production",
		originUrl:
			"https://image-processor-prod-158363594746.asia-northeast1.run.app",
		webUrl: "https://omojan.com",
	},
	staging: {
		bucket: "omojan-ugc-stg",
		domain: "cdn-stg.omojan.com",
		name: "cdn-staging",
		originUrl:
			"https://image-processor-stg-158363594746.asia-northeast1.run.app",
		webUrl: "https://stg.omojan.com",
	},
};

export default defineConfig((ctx) => {
	const target = targets[ctx.mode ?? "development"];
	// モードを打ち間違えたときはエラー
	if (!target) {
		throw new Error(`未知のモードです: ${ctx.mode}`);
	}
	const isLocal = target.domain === undefined;
	// 開発環境は、ここで宣言したキーだけを .dev.vars（e2e は .dev.vars.e2e）からワーカーに渡す。
	// デプロイ先で宣言すると、未設定のシークレットがあるときデプロイが失敗するようになる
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
