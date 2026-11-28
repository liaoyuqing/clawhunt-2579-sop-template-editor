import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// Vite dev server + build config. Port is taken from the PORT env var when set.
export default defineConfig({
  plugins: [react()],
  server: { port: Number(process.env.PORT ?? 5173) },
  build: { outDir: "dist", sourcemap: false },
});
