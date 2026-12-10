import { BackIcon } from "./Icons.tsx";
import type { HTMLAttributes, ReactNode } from "react";

/**
 * A thing open in the side panel, a box or a faint option (Design - Smart Map,
 * Gestures and placement): the way back if it has one, its name and what's in
 * it, then the Ask box at the foot, the same for every kind.
 */
export function PanelView({
  back,
  ask,
  rootProps,
  children,
}: {
  /** Where back goes: the box it hangs from. A box's own view has none. */
  back?: { label: string; onBack: () => void } | undefined;
  /** The Ask box and what stands in for it (no agent on, signed out): Think's askBox. */
  ask: ReactNode;
  rootProps?: HTMLAttributes<HTMLDivElement> & { className?: string };
  children: ReactNode;
}) {
  const { className, ...rest } = rootProps ?? {};
  return (
    <div className={`think think-home${className ? ` ${className}` : ""}`} {...rest}>
      {back ? (
        <div className="think-head">
          <button
            type="button"
            className="think-back think-back-named"
            aria-label={`Back to ${back.label}`}
            onClick={back.onBack}
          >
            <BackIcon />
            <span className="think-back-to">{back.label}</span>
          </button>
        </div>
      ) : null}
      {children}
      <div className="think-foot">{ask}</div>
    </div>
  );
}
