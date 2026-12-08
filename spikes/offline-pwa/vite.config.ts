import { defineConfig } from "vite";
import { VitePWA } from "vite-plugin-pwa";

// The Content-Security-Policy of docs/architecture/security.md, "HTTP security headers".
export const SECURITY_MD_CSP =
  "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self'; img-src 'self' data: blob:; font-src 'self'; connect-src 'self'; worker-src 'self'; manifest-src 'self'; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'; upgrade-insecure-requests";
// WebKit applies upgrade-insecure-requests to http://127.0.0.1, so the preview serves the CSP without it.
export const CSP = SECURITY_MD_CSP.replace("; upgrade-insecure-requests", "");

export default defineConfig({
  build: { rollupOptions: { input: ["index.html", "score.html"] } },
  preview: { headers: { "Content-Security-Policy": CSP } },
  plugins: [
    VitePWA({
      registerType: "autoUpdate",
      injectRegister: false,
      manifest: { name: "selah offline spike", short_name: "selah", start_url: "/", display: "standalone" },
      workbox: {
        globPatterns: ["**/*.{html,js,css,webmanifest}"],
        globIgnores: ["scores/**", "pdfjs/**"],
        navigateFallback: "/index.html",
        navigateFallbackDenylist: [/^\/api\//, /^\/scores\//],
      },
    }),
  ],
});
