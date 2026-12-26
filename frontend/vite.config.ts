import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, ".", "");
  const apiHost = env.SOURAI_API_HOST || "127.0.0.1";
  const apiPort = env.SOURAI_API_PORT || "8000";
  const uiPort = Number(env.SOURAI_UI_PORT || 5173);
  const basePath = env.VITE_BASE_PATH || "/";

  return {
    base: basePath,
    plugins: [react()],
    server: {
      host: "127.0.0.1",
      port: Number.isFinite(uiPort) ? uiPort : 5173,
      strictPort: true,
      proxy: {
        "/api": {
          target: `http://${apiHost}:${apiPort}`,
          changeOrigin: false,
        },
      },
    },
  };
});
