import { LockIcon, UnlockIcon } from "./Icons.tsx";

/** A chat's lock in its message box: open while public, shut and named while private. */
export function PrivacyLock({
  on,
  onToggle,
  disabled = false,
}: {
  on: boolean;
  onToggle: () => void;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      className={`think-lock${on ? " on" : ""}`}
      aria-pressed={on}
      aria-label={on ? "Private chat" : "Public chat"}
      title={
        on
          ? "Private: only you see it. Click to make it public"
          : "Public: click to make it private"
      }
      disabled={disabled}
      onClick={onToggle}
    >
      {on ? <LockIcon /> : <UnlockIcon />}
      {on ? "Private" : null}
    </button>
  );
}
