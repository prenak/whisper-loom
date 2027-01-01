import { resolve } from "node:path";
import { defineConfig } from "vite";

export default defineConfig({
  root: resolve(__dirname, "src/renderer"),
  base: "./",
  build: {
    outDir: resolve(__dirname, "dist/renderer"),
    emptyOutDir: true,
    rollupOptions: {
      input: {
        pill: resolve(__dirname, "src/renderer/pill/index.html"),
        settings: resolve(__dirname, "src/renderer/settings/index.html"),
      },
    },
  },
});
