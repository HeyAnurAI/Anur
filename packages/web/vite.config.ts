import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

// localhost, not 127.0.0.1: Chrome keeps storage and permissions by name, and the helper pairs with one.
const at = { host: "localhost", port: 4390, strictPort: true };

export default defineConfig({
  plugins: [react()],
  // The map comes from packages/desktop: one React between them.
  resolve: { dedupe: ["react", "react-dom", "@codemirror/state", "@codemirror/view"] },
  server: at,
  preview: { ...at, headers: { "X-Frame-Options": "DENY" } },
  build: { chunkSizeWarningLimit: 4000 },
});
