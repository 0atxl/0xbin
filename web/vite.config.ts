import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, ".", "FAINTLY_");
  const apiTarget = env.FAINTLY_API_PROXY_TARGET ?? "http://127.0.0.1:8080";
  const hostedPreview = env.FAINTLY_HOSTED_PREVIEW === "true";
  return {
    plugins: [
      react(),
      {
        name: "faintly-hosted-preview",
        apply: "serve",
        transformIndexHtml(html: string) {
          return hostedPreview
            ? html.replace(
                'data-hosted-service="false"',
                'data-hosted-service="true"',
              )
            : html;
        },
      },
    ],
    build: {
      outDir: "../internal/webassets/dist",
      emptyOutDir: true,
      assetsInlineLimit: 0,
    },
    server: {
      proxy: {
        "/api": { target: apiTarget, ws: true },
        "/health": apiTarget,
      },
    },
  };
});
