import { defineConfig } from "vite";
import pkg from "./package.json" with { type: "json" };

// Versionsanzeige in der App: "<version> Beta", solange Version < 1.0.0
const label = pkg.version + (pkg.version.startsWith("0.") ? " Beta" : "");

export default defineConfig({
  base: "./",
  // eigene, leere PostCSS-Config: nicht die Tailwind-Config von ArtCyc im Elternordner erben
  css: { postcss: {} },
  define: { __APP_VERSION__: JSON.stringify(label) },
  build: { outDir: "dist", target: "es2020" },
});
