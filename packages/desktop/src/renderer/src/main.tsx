import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App.tsx";
import { anur } from "./bridge.ts";
import "./app.css";
import "./quiet.ts";
import "@fontsource-variable/source-serif-4/opsz.css";
import "@fontsource-variable/source-serif-4/opsz-italic.css";
import { applyTheme, followTheme, loadTheme } from "./regions/theme-pref.ts";
import { reportErrors } from "./error-reports.ts";
import { applyPageFont, followPageFont, loadPageFont } from "./regions/font-pref.ts";

// The Mac window's chrome is glass: macOS draws its sidebar material behind the
// window, and the frame's paper lets it through (styles/base.css). The page stays solid.
if (navigator.userAgent.includes("Mac")) {
  const html = document.documentElement;
  html.classList.add("glass");
  // macOS draws the glass in its own appearance: told Anur's theme, it matches the page.
  const tell = () => {
    const t = html.dataset.theme;
    void anur.call("app:theme", { pref: t === "light" || t === "dark" ? t : "system" });
  };
  new MutationObserver(tell).observe(html, { attributes: true, attributeFilter: ["data-theme"] });
  tell();
}

reportErrors("window");
applyTheme(loadTheme(window.localStorage));
followTheme();
applyPageFont(loadPageFont(window.localStorage));
followPageFont();

const root = document.getElementById("root");
if (!root) throw new Error("no #root element");
createRoot(root).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
