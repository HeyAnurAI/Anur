import { LockIcon } from "./Icons.tsx";

/**
 * The private chats' lock, on a decision only its person sees: one kept in their
 * `.anur/personal/` or in a private chat of theirs. A team decision has none.
 */
export function PrivateMark() {
  return (
    <span className="private-mark" title="Private: only you see it">
      <LockIcon label="Private" />
    </span>
  );
}
