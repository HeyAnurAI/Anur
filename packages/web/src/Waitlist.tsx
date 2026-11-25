/** The page for someone not let in yet: one thing to do, leave an email. */
import { useState, type SyntheticEvent } from "react";
import type { WaitlistService } from "@anur/services";
import appIcon from "../../../brand/app-icon-1024.png";

type State =
  | { kind: "idle" }
  | { kind: "sending" }
  | { kind: "joined"; email: string }
  | { kind: "error"; text: string };

// A first look for typos; the server decides what a valid address is.
const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

export function Waitlist({
  waitlist,
  ended,
}: {
  waitlist: Pick<WaitlistService, "join">;
  /** They came with a link that no longer works. */
  ended: boolean;
}) {
  const [email, setEmail] = useState("");
  const [state, setState] = useState<State>({ kind: "idle" });

  const submit = async (event: SyntheticEvent) => {
    event.preventDefault();
    const address = email.trim();
    if (!EMAIL.test(address)) {
      setState({ kind: "error", text: "That email address doesn't look right." });
      return;
    }
    setState({ kind: "sending" });
    const answer = await waitlist.join({ email: address });
    if (answer.kind === "joined") setState({ kind: "joined", email: address });
    else if (answer.kind === "rejected")
      setState({ kind: "error", text: "That email address doesn't look right." });
    else setState({ kind: "error", text: "That didn't go through. Try again." });
  };

  return (
    <div className="web-elsewhere">
      <main className="web-waitlist">
        <img className="web-waitlist-mark" src={appIcon} alt="" width={44} height={44} />
        {state.kind === "joined" ? (
          <>
            <h1>You&apos;re on the list</h1>
            <p role="status">
              We&apos;ll email <strong>{state.email}</strong> the app and your link to the map when
              your spot opens.
            </p>
          </>
        ) : (
          <>
            <h1>Anur&apos;s map isn&apos;t open to everyone yet</h1>
            {ended ? (
              <p className="web-waitlist-ended" role="status">
                Your link no longer works. Reply to the email it came in and we&apos;ll send a new
                one.
              </p>
            ) : (
              <p>
                Leave your email. When your spot opens, we&apos;ll send you the app for Mac or
                Windows and your own link to the map.
              </p>
            )}
            <form
              className="web-waitlist-form"
              onSubmit={(event) => {
                void submit(event);
              }}
              noValidate
            >
              <input
                className="settings-input"
                type="email"
                inputMode="email"
                autoComplete="email"
                aria-label="Email address"
                placeholder="you@example.com"
                value={email}
                disabled={state.kind === "sending"}
                onChange={(event) => {
                  setEmail(event.target.value);
                  if (state.kind === "error") setState({ kind: "idle" });
                }}
              />
              <button
                type="submit"
                className="settings-button primary"
                disabled={state.kind === "sending"}
              >
                {state.kind === "sending" ? "Joining…" : "Join the waitlist"}
              </button>
            </form>
            {state.kind === "error" && (
              <p className="web-waitlist-error" role="alert">
                {state.text}
              </p>
            )}
          </>
        )}
      </main>
    </div>
  );
}
