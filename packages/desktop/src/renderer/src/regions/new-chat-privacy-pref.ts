import { useEffect, useState } from "react";

/**
 * How new agent chats start (Settings → General): private, kept on this Mac and never
 * committed, unless the person picks public. Kept on this Mac; every open window follows.
 */
export type NewChatPrivacy = "private" | "public";

const KEY = "anur.newChatPrivacy";
const CHANGED = "anur:new-chat-privacy";

export function loadNewChatPrivacy(storage: Pick<Storage, "getItem">): NewChatPrivacy {
  try {
    return storage.getItem(KEY) === "public" ? "public" : "private";
  } catch {
    return "private";
  }
}

export function saveNewChatPrivacy(storage: Pick<Storage, "setItem">, value: NewChatPrivacy) {
  try {
    storage.setItem(KEY, value);
  } catch {
    // Storage blocked: the choice holds until Anur restarts.
  }
  window.dispatchEvent(new CustomEvent(CHANGED));
}

/** How new chats start now, following a change made here or in another window. */
export function useNewChatPrivacy(): NewChatPrivacy {
  const [value, setValue] = useState(() => loadNewChatPrivacy(window.localStorage));
  useEffect(() => {
    const read = () => {
      setValue(loadNewChatPrivacy(window.localStorage));
    };
    const onStorage = (e: StorageEvent) => {
      if (e.key === KEY) read();
    };
    window.addEventListener(CHANGED, read);
    window.addEventListener("storage", onStorage);
    return () => {
      window.removeEventListener(CHANGED, read);
      window.removeEventListener("storage", onStorage);
    };
  }, []);
  return value;
}
