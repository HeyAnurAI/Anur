import { LockIcon, UnlockIcon } from "./Icons.tsx";

/**
 * A chat's lock in its message box: a shut lock alone while private, which new chats are,
 * and an open lock named Shared while everyone with the folder sees it (Harshit, 2026-12-15).
 */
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
      aria-label={on ? "Private chat" : "Shared chat"}
      title={
        on
          ? "Private: only you see it. Click to share it with everyone who has the folder"
          : "Shared: everyone who has the folder sees it. Click to make it private"
      }
      disabled={disabled}
      onClick={onToggle}
    >
      {on ? <LockIcon /> : <UnlockIcon />}
      {on ? null : "Shared"}
    </button>
  );
}
