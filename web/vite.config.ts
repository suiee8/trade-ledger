
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { defineConfig } from "vitest/config";
import { VitePWA } from "vite-plugin-pwa";

// Vite's dev server injects an inline React Refresh preamble, so only the dev server may allow inline scripts.
const apiOrigin = new URL(process.env.VITE_API_URL || "http://127.0.0.1:8000").origin;
const contentSecurityPolicy = (scriptSrc: string) =>
  `default-src 'self'; script-src ${scriptSrc}; connect-src 'self' ${apiOrigin} http://localhost:8000 ws://127.0.0.1:5173 ws://localhost:5173; img-src 'self' data: blob:; style-src ${scriptSrc}; font-src 'self' data:; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'`;

const securityHeaders = (scriptSrc: string) => ({
  "Content-Security-Policy": contentSecurityPolicy(scriptSrc),
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "no-referrer",
  "Cross-Origin-Opener-Policy": "same-origin",
  "Cross-Origin-Resource-Policy": "same-origin",
  "X-Frame-Options": "DENY",
  "Permissions-Policy":
    "accelerometer=(), camera=(), geolocation=(), gyroscope=(), microphone=(), payment=(), usb=()",
});

const siteOrigin = process.env.VITE_SITE_ORIGIN;
if (siteOrigin && (new URL(siteOrigin).origin !== siteOrigin || !siteOrigin.startsWith("https://"))) {
  throw new Error("VITE_SITE_ORIGIN must be a canonical HTTPS origin without a trailing slash");
}

const fromECharts = createRequire(import.meta.resolve("echarts/package.json"));

export default defineConfig({
  build: {
    rollupOptions: {
      output: {
        // Keep the chart stack lazy and avoid large temporary transforms on Windows.
        manualChunks: {
          react: ["react", "react-dom/client"],
          renderer: [fromECharts.resolve("zrender/lib/zrender.js")],
          charts: ["echarts/core"],
        },
      },
    },
  },
  plugins: [
    {
      name: "chart-licenses",
      apply: "build",
      generateBundle() {
        const files = ["./NOTICE", "./LICENSE", "./licenses/LICENSE-d3", "zrender/LICENSE"];
        for (const file of files) {
          this.emitFile({
            type: "asset",
            fileName: `licenses/echarts/${file.replace(/^\.\//, "")}.txt`,
            source: readFileSync(fromECharts.resolve(file)),
          });
        }
      },
    },
    {
      name: "social-preview",
      transformIndexHtml(html) {
        return siteOrigin
          ? html.replace('content="/social-preview.png"', `content="${siteOrigin}/social-preview.png"`)
          : html;
      },
    },
    react(),
    tailwindcss(),
    VitePWA({
      registerType: "autoUpdate",
      workbox: { navigateFallbackDenylist: [/^\/(api|health|docs|redoc|openapi\.json)(?:\/|[?]|$)/] },
      includeAssets: ["favicon.svg", "apple-touch-icon.png", "icon-192.png", "icon-512.png"],
      manifest: {
        name: "Trade Ledger",
        short_name: "Ledger",
        description: "Trade Ledger is a local-first trading journal. Not financial advice.",
        theme_color: "#0B0D11",
        background_color: "#0B0D11",
        display: "standalone",
        start_url: "/",
        icons: [
          { src: "icon-192.png", sizes: "192x192", type: "image/png" },
          { src: "icon-512.png", sizes: "512x512", type: "image/png" },
        ],
      },
    }),
  ],
  server: {
    host: "127.0.0.1",
    port: 5173,
    strictPort: true,
    headers: securityHeaders("'self' 'unsafe-inline'"),
  },
  preview: {
    host: "127.0.0.1",
    port: 5173,
    strictPort: true,
    headers: securityHeaders("'self'"),
  },
  test: {
    environment: "node",
    coverage: {
      provider: "v8",
      include: ["src/lib/{api,format,theme}.ts", "src/shader/{controller,gpuTimer}.ts"],
      reporter: ["text", "html"],
      thresholds: { lines: 75, statements: 75, branches: 65, functions: 70 },
    },
    include: ["src/**/*.test.{ts,tsx}"],
  },
});
