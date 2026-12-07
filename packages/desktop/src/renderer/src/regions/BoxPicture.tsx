/**
 * A box's picture on the map (36.4): the first image its text embeds, as a
 * thumbnail under its name. Read as the page reads an embed (`image:read`), and
 * kept once read, so redrawing the map doesn't read it again. A click on the
 * picture of a box already picked opens it full size; the first click picks the
 * box, as on any box.
 */
import { useEffect, useRef, useState } from "react";
import { anur } from "../bridge.ts";

const read = new Map<string, Promise<string | null>>();

/** The picture's data URL, read once for each place it's embedded from. */
function pictureUrl(target: string, from: string): Promise<string | null> {
  const key = `${from}\u0000${target}`;
  let p = read.get(key);
  if (!p) {
    p = anur
      .call("image:read", { target, from })
      .then((r) => (r.kind === "image" ? r.dataUrl : null))
      .catch(() => null);
    read.set(key, p);
    // A picture that wasn't there yet, such as one still being saved, is read again next time.
    void p.then((url) => {
      if (url === null) read.delete(key);
    });
  }
  return p;
}

export function BoxPicture({
  target,
  from,
  picked,
  onOpen,
}: {
  target: string;
  /** The doc it's embedded in, which finds it as Obsidian would. */
  from: string;
  /** Whether its box is picked now: a click on it then opens it. */
  picked: boolean;
  onOpen: (url: string, name: string) => void;
}) {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    void pictureUrl(target, from).then((u) => {
      if (live) setUrl(u);
    });
    return () => {
      live = false;
    };
  }, [target, from]);
  /** Whether the box was picked as this click began. */
  const wasPicked = useRef(false);
  const name = target.split("/").pop() ?? target;
  return (
    <div className="map-box-picture" aria-label={name}>
      {url ? (
        <img
          src={url}
          alt={name}
          draggable={false}
          onPointerDown={() => {
            wasPicked.current = picked;
          }}
          onClick={() => {
            if (wasPicked.current) onOpen(url, name);
          }}
        />
      ) : (
        <span className="quiet">{name}</span>
      )}
    </div>
  );
}
