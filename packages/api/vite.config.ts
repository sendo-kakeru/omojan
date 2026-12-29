import { cloudflare } from "@cloudflare/vite-plugin";
import { defineConfig } from "vite";

export default defineConfig({
	// cf コマンドの --mode をデフォルト development
	mode: "development",
	plugins: [cloudflare()],
	server: {
		port: 8787,
		strictPort: true,
	},
});
