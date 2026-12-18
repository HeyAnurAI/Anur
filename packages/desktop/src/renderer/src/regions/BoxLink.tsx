import { useState } from "react";
import { LinkIcon } from "./Icons.tsx";
import { ServiceIcon, linkService } from "../icons/services/index.tsx";

/** How many links show before "N more": one or two rows of chips (2026-12-17). */
export const LINKS_SHOWN = 3;

const stop = (e: React.SyntheticEvent) => {
  e.stopPropagation();
};

/** A box's links, each address once, in the order its text has them. */
export function uniqueLinks<T extends { url: string }>(links: readonly T[]): T[] {
  const seen = new Set<string>();
  return links.filter((l) => !seen.has(l.url) && Boolean(seen.add(l.url)));
}

/**
 * A box's web links at the top of its card, as chips (Harshit, 2026-12-17): the site's
 * mark and the link's words, its address on hover; a click opens it. Past LINKS_SHOWN,
 * "N more" shows the rest.
 */
export function CardLinks({
  links,
  onOpen,
}: {
  links: readonly { label: string; url: string }[];
  onOpen: (url: string) => void;
}) {
  const [all, setAll] = useState(false);
  const each = uniqueLinks(links);
  const shown = all ? each : each.slice(0, LINKS_SHOWN);
  const more = each.length - LINKS_SHOWN;
  return (
    <div className="map-peek-links" onPointerDown={stop}>
      {shown.map((l, i) => {
        const site = linkService(l.url);
        return (
          <button
            key={`${String(i)}:${l.url}`}
            type="button"
            className="map-peek-link"
            title={l.url}
            onClick={(e) => {
              e.stopPropagation();
              onOpen(l.url);
            }}
          >
            {site ? <ServiceIcon service={site} /> : <LinkIcon />}
            <span>{l.label || l.url}</span>
          </button>
        );
      })}
      {more > 0 ? (
        <button
          type="button"
          className="map-peek-link more"
          onClick={(e) => {
            e.stopPropagation();
            setAll((a) => !a);
          }}
        >
          {all ? "Show less" : `${String(more)} more`}
        </button>
      ) : null}
    </div>
  );
}
