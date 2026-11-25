import { useEffect, useState } from "react";

/**
 * Which view a doc opens in the first time (Settings → General), per space:
 * the map, by default, or the page. After that each doc reopens as it was left.
 * A space with no choice of its own takes the one made before choices were per space.
 */
export type DocView = "map" | "page";

const KEY = "anur.docView";
const keyOf = (space: string | null) => (space ? `${KEY}:${space}` : KEY);
const CHANGED = "anur:doc-view";

export function loadDocView(storage: Pick<Storage, "getItem">, space: string | null): DocView {
  try {
    const own = space ? storage.getItem(keyOf(space)) : null;
    return (own ?? storage.getItem(KEY)) === "page" ? "page" : "map";
  } catch {
    return "map";
  }
}

export function saveDocView(
  storage: Pick<Storage, "setItem">,
  view: DocView,
  space: string | null,
) {
  try {
    storage.setItem(keyOf(space), view);
  } catch {
    // Storage blocked: the choice holds until Anur restarts.
  }
  if (typeof window !== "undefined") window.dispatchEvent(new CustomEvent(CHANGED));
}

/** The space's choice now, following changes made here or in another window. */
export function useDocView(space: string | null): DocView {
  const [view, setView] = useState<DocView>(() => loadDocView(window.localStorage, space));
  useEffect(() => {
    const read = () => {
      setView(loadDocView(window.localStorage, space));
    };
    read();
    const onStorage = (e: StorageEvent) => {
      if (e.key === KEY || e.key === keyOf(space)) read();
    };
    window.addEventListener(CHANGED, read);
    window.addEventListener("storage", onStorage);
    return () => {
      window.removeEventListener(CHANGED, read);
      window.removeEventListener("storage", onStorage);
    };
  }, [space]);
  return view;
}
