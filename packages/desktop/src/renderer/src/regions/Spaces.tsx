import { useEffect, useRef, useState } from "react";
import { anur } from "../bridge.ts";
import { shortSpacePath } from "../layout/space-path.ts";
import { OpenFromButtons } from "./PluginUI.tsx";
import type { Response } from "../../../shared/ipc-contract.ts";

/**
 * Spaces (Spaces mock; docs/anur-folder.md): the start page's list of them,
 * and the switcher at the foot of the files panel, as in Obsidian.
 */

type Space = Response<"spaces:list">["spaces"][number];

/** The spaces, and a way to take one off Anur's lists (its folder and .anur stay). */
function useSpaces(open: boolean): [Space[], (path: string) => void] {
  const [spaces, setSpaces] = useState<Space[]>([]);
  useEffect(() => {
    if (!open) return;
    void anur.call("spaces:list", {}).then((r) => {
      setSpaces(r.spaces);
    });
  }, [open]);
  const forget = (path: string) => {
    void anur.call("spaces:forget", { path }).then((r) => {
      if (r.error === null) setSpaces((was) => was.filter((v) => v.path !== path));
    });
  };
  return [spaces, forget];
}

/** The × that takes a space off the list, shown on hover; none for a space open in a window, or one that stays. */
function ForgetButton({ space, onForget }: { space: Space; onForget: (path: string) => void }) {
  if (space.open || space.stays) return null;
  return (
    <button
      type="button"
      className="space-forget"
      aria-label={`Remove ${space.name} from Anur`}
      title="Remove from Anur. The folder stays."
      onPointerDown={(e) => {
        e.stopPropagation();
      }}
      onClick={(e) => {
        e.stopPropagation();
        onForget(space.path);
      }}
    >
      ×
    </button>
  );
}

const initial = (name: string) => (name.trim()[0] ?? "?").toUpperCase();

/** Open a space; resolves with why it didn't open, or null. */
function openSpace(path: string): Promise<string | null> {
  return anur.call("spaces:open", { path }).then(
    (r) => r.error,
    (e: unknown) => (e instanceof Error ? e.message : String(e)),
  );
}

/** The start page's spaces, newest first, each opened with a click; `onHover` hears the pointer rest on one. */
export function SpaceList({
  onHover,
}: {
  onHover?: (space: { path: string; name: string } | null) => void;
} = {}) {
  const [spaces, forget] = useSpaces(true);
  /** The space clicked that didn't open, and why, such as being open in another window or tab. */
  const [why, setWhy] = useState<{ path: string; reason: string } | null>(null);
  if (spaces.length === 0) return null;
  return (
    <>
      <ul
        className="space-list"
        aria-label="Your spaces"
        onPointerLeave={() => {
          onHover?.(null);
        }}
      >
        {spaces.map((v) => (
          <li key={v.path}>
            <button
              type="button"
              className="space-row"
              onPointerEnter={() => {
                onHover?.({ path: v.path, name: v.name });
              }}
              onFocus={() => {
                onHover?.({ path: v.path, name: v.name });
              }}
              onBlur={() => {
                onHover?.(null);
              }}
              onClick={() => {
                setWhy(null);
                void openSpace(v.path).then((reason) => {
                  setWhy(reason ? { path: v.path, reason } : null);
                });
              }}
            >
              <span className="space-icon" aria-hidden="true">
                {initial(v.name)}
              </span>
              <span className="space-name">{v.name}</span>
              {v.github ? <span className="space-github">● GitHub</span> : null}
              <span className="space-path" title={v.path}>
                {shortSpacePath(v.path)}
              </span>
            </button>
            <ForgetButton space={v} onForget={forget} />
            {why?.path === v.path ? (
              // Under the space clicked, so the click visibly answers (Harshit, 2026-12-16).
              <div className="space-why" role="alert">
                <span className="space-why-mark" aria-hidden="true">
                  !
                </span>
                <span className="space-why-text">
                  <b>{`${v.name} didn't open`}</b>
                  {why.reason}
                </span>
                <button
                  type="button"
                  className="space-why-close"
                  aria-label="Dismiss"
                  onClick={() => {
                    setWhy(null);
                  }}
                >
                  ×
                </button>
              </div>
            ) : null}
          </li>
        ))}
      </ul>
    </>
  );
}

/** The open space's name at the foot of the files panel; a click lists spaces to switch to. */
export function SpaceSwitcher({
  name,
  path,
  onNewSpace,
  onOpenFolder,
}: {
  name: string;
  path: string;
  onNewSpace: () => void;
  onOpenFolder: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [spaces, forget] = useSpaces(open);
  const host = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => {
      if (!host.current?.contains(e.target as Node)) setOpen(false);
    };
    window.addEventListener("pointerdown", away, true);
    return () => {
      window.removeEventListener("pointerdown", away, true);
    };
  }, [open]);
  const close = () => {
    setOpen(false);
  };
  return (
    <div className="space-switcher" ref={host}>
      {open ? (
        <div className="space-menu" role="menu">
          {/* The spaces scroll; the actions under them stay in view. */}
          <div className="space-menu-list">
            {spaces.map((v) => (
              <div key={v.path} className="space-menu-row">
                <button
                  type="button"
                  role="menuitem"
                  className={`space-menu-item${v.path === path ? " on" : ""}`}
                  title={v.path}
                  onClick={() => {
                    close();
                    if (v.path !== path) void openSpace(v.path);
                  }}
                >
                  <span className="space-icon small" aria-hidden="true">
                    {initial(v.name)}
                  </span>
                  <span className="truncate">{v.name}</span>
                </button>
                <ForgetButton space={v} onForget={forget} />
              </div>
            ))}
          </div>
          <div className="space-menu-sep" />
          <button
            type="button"
            role="menuitem"
            className="space-menu-item"
            onClick={() => {
              close();
              onNewSpace();
            }}
          >
            New space…
          </button>
          <button
            type="button"
            role="menuitem"
            className="space-menu-item"
            onClick={() => {
              close();
              onOpenFolder();
            }}
          >
            Open folder as space…
          </button>
          <div className="space-menu-from">
            <OpenFromButtons />
          </div>
        </div>
      ) : null}
      <button
        type="button"
        className="space-current"
        aria-haspopup="menu"
        aria-expanded={open}
        title={path}
        onClick={() => {
          setOpen((o) => !o);
        }}
      >
        <span className="space-icon small" aria-hidden="true">
          {initial(name)}
        </span>
        <span className="truncate">{name}</span>
        <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true">
          <path d="M2 6.5 5 3.5 8 6.5" fill="none" stroke="currentColor" strokeWidth="1.4" />
        </svg>
      </button>
    </div>
  );
}
