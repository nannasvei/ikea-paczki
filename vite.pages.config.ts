import react from "@vitejs/plugin-react";
import { defineConfig, type Plugin } from "vite";

// Podgląd linku (og:image) wymaga pełnego adresu. W GitHub Actions SITE_URL to adres strony
// z kroku configure-pages; lokalnie zostaje ścieżka względna.
const siteUrl = (): Plugin => ({
  name: "site-url",
  transformIndexHtml: html => html.replaceAll("%SITE_URL%", (process.env.SITE_URL ?? ".").replace(/\/$/, ""))
});

export default defineConfig({
  base: "./",
  plugins: [react(), siteUrl()],
  build: {
    outDir: "pages-dist",
    emptyOutDir: true
  }
});
