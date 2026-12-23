import { defineConfig } from "vite";
import pkg from "./package.json" with { type: "json" };

// Versionsanzeige in den Einstellungen der App.
const label = pkg.version;

// jsPDF bringt für „Webseite → PDF“ drei Pakete mit, die hier nie geladen
// werden. Ohne sie ist der Web-Teil der App ein Drittel kleiner.
const unused = ["html2canvas", "canvg", "dompurify"];
const withoutUnused = {
  name: "ohne-unbenutzte-pakete",
  enforce: "pre",
  resolveId: (id) => (unused.includes(id) ? "\0leer" : null),
  load: (id) => (id === "\0leer" ? "export default {}" : null),
};

export default defineConfig({
  plugins: [withoutUnused],
  base: "./",
  // eigene, leere PostCSS-Config: nicht die Tailwind-Config von ArtCyc im Elternordner erben
  css: { postcss: {} },
  define: { __APP_VERSION__: JSON.stringify(label) },
  build: { outDir: "dist", target: "es2020" },
});
