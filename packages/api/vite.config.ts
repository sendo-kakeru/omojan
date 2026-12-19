import { cloudflare } from "@cloudflare/vite-plugin";
import { defineConfig } from "vite";

export default defineConfig({
	plugins: [cloudflare()],
	server: {
		// web の VITE_API_URL と E2E（packages/web/playwright.config.ts）が指すポート
		port: 8787,
		strictPort: true,
	},
});
