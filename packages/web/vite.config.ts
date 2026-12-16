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
  build: {
    chunkSizeWarningLimit: 4000,
    // The map, the Mac app's own interface for a folder on the Mac (Design - Web Spaces), and the page an Anur link opens.
    rolldownOptions: { input: { main: "index.html", space: "space.html", open: "open.html" } },
  },
  // The app version usage events carry: Amplify's commit, else "local".
  define: {
    __ANUR_WEB_VERSION__: JSON.stringify(process.env.AWS_COMMIT_ID?.slice(0, 7) ?? "local"),
  },
});
