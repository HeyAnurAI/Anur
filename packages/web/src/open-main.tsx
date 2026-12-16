/**
 * The page an Anur link opens (core links/anur-link.ts): it hands the link's query to the
 * Mac app as anur://open, over the new tab's backdrop, so it looks like Anur's own first screen.
 */
import { StrictMode, useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import "@fontsource-variable/source-serif-4/opsz.css";
import "../../desktop/src/renderer/src/app.css";
import "./web.css";
import { NewTabBackdrop } from "../../desktop/src/renderer/src/regions/NewTabBackdrop.tsx";
import { applyTheme, loadTheme } from "../../desktop/src/renderer/src/regions/theme-pref.ts";

const target = `anur://open${location.search}${location.hash}`;
const file = new URLSearchParams(location.search).get("file") ?? "";
const name = (file.split("/").pop() ?? "").replace(/\.md$/i, "");

function OpenPage() {
  // "No Anur on this Mac?" once the app has had a moment to open.
  const [late, setLate] = useState(false);
  useEffect(() => {
    location.href = target;
    const t = setTimeout(() => {
      setLate(true);
    }, 1500);
    return () => {
      clearTimeout(t);
    };
  }, []);
  return (
    <div className="map first-question web-open">
      <NewTabBackdrop />
      <div className="first-question-in">
        <h1>{name || "Opening in Anur"}</h1>
        <p className="first-question-why">
          It opens in your copy of the folder, wherever it is on your Mac.
        </p>
        <div className="first-question-actions">
          <a className="primary-button" href={target}>
            Open in Anur
          </a>
        </div>
        <p className="web-under" style={{ visibility: late ? "visible" : "hidden" }}>
          No Anur on this Mac? <a href="https://heyanur.ai">Get Anur</a>
        </p>
      </div>
    </div>
  );
}

applyTheme(loadTheme(window.localStorage));
const root = document.getElementById("root");
if (!root) throw new Error("no #root element");
createRoot(root).render(
  <StrictMode>
    <OpenPage />
  </StrictMode>,
);
