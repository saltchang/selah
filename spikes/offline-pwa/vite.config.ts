import { defineConfig } from "vite";
import { VitePWA } from "vite-plugin-pwa";

export default defineConfig({
  plugins: [
    VitePWA({
      registerType: "autoUpdate",
      injectRegister: false,
      manifest: { name: "selah offline spike", short_name: "selah", start_url: "/", display: "standalone" },
      workbox: {
        globPatterns: ["**/*.{html,js,css,webmanifest}"],
        globIgnores: ["scores/**"],
        navigateFallback: "/index.html",
        navigateFallbackDenylist: [/^\/api\//, /^\/scores\//],
      },
    }),
  ],
});
