import { createServer } from "node:net";
import { cloudflare } from "@cloudflare/vite-plugin";
import { reactRouter } from "@react-router/dev/vite";
import { sentryReactRouter } from "@sentry/react-router/vite";
import tailwindcss from "@tailwindcss/vite";
import { object, pipe, string, url } from "valibot";
import { defineConfig } from "vite";
import ValibotEnvPlugin from "vite-plugin-valibot-env";
import tsconfigPaths from "vite-tsconfig-paths";

export const webClientEnvSchema = object({
	VITE_API_URL: pipe(string(), url()),
	VITE_COGNITO_CLIENT_ID: string(),
	VITE_COGNITO_DOMAIN: pipe(string(), url()),
	VITE_COGNITO_USER_POOL_ID: string(),
});

function isPortFree({ port }: { port: number }): Promise<boolean> {
	return new Promise((resolve) => {
		const server = createServer()
			.once("error", () => resolve(false))
			.once("listening", () => server.close(() => resolve(true)))
			.listen(port, "127.0.0.1");
	});
}

// 開発サーバーは api（9229）と cdn（9230）と同時に起動する。インスペクターを空きポートの自動選択に任せると、
// 3 つが同じポートを取り合って起動に失敗するので、9231 が空いていればそこに固定する。
// 空いていないとき（別のチェックアウトで起動中など）と、開発サーバーの起動中にも実行するビルド（プリレンダー）とプレビューは、自動選択に任せる
const DEV_INSPECTOR_PORT = 9231;

export default defineConfig(async (config) => ({
	define: {
		global: "globalThis",
	},
	plugins: [
		cloudflare({
			inspectorPort:
				config.command === "serve" &&
				!config.isPreview &&
				(await isPortFree({ port: DEV_INSPECTOR_PORT }))
					? DEV_INSPECTOR_PORT
					: undefined,
			viteEnvironment: { name: "ssr" },
		}),
		tailwindcss(),
		reactRouter(),
		tsconfigPaths(),
		ValibotEnvPlugin(webClientEnvSchema),
		sentryReactRouter(
			{
				// An auth token is required for uploading source maps;
				// store it in an environment variable to keep it secure.
				authToken: process.env.SENTRY_AUTH_TOKEN,
				org: "b7d94dc9e89b",
				project: "node-cloudflare-workers",
			},
			config,
		),
	],
	server: {
		// NOTE: 起動時に全クライアントモジュールを変換させ、依存の事前バンドルを完了させる。
		// これを省くとリクエスト到達時に依存が新規発見されて再最適化が走り、その間に読み込まれたページは 504 (Outdated Optimize Dep) でクライアント JS を取得できずハイドレーションされない（E2E が dev サーバー上で動くため実害が出る）。
		warmup: {
			clientFiles: [
				"./app/**/*.ts",
				"./app/**/*.tsx",
				"!./app/**/*.stories.tsx",
			],
		},
	},
}));
