import { cloudflare } from "@cloudflare/vite-plugin";
import { defineConfig } from "vite";

// api（8787、インスペクターは既定の 9229）と同時に起動するので、どちらのポートもずらす
export default defineConfig({
	// cf コマンドの --mode をデフォルト development
	mode: "development",
	plugins: [cloudflare({ inspectorPort: 9230 })],
	server: {
		port: 8788,
		strictPort: true,
	},
});
