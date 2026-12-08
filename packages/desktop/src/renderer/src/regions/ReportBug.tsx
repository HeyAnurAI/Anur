import { useEffect, useRef, useState } from "react";
import type { Response } from "../../../shared/ipc-contract.ts";
import { anur } from "../bridge.ts";
import { reportRows, rowBytes, sizeLabel, type ReportRow } from "../layout/report-files.ts";

/** How long a report is kept, as AnurService's KEEP_DAYS has it. */
const KEEP_DAYS = 30;

/**
 * Report a bug (mock): one optional line for what the person expected, then
 * everything that's sent, each with Look. Send uploads it; a note gives the id.
 */
export function ReportBug({
  docPath,
  docText,
  onClose,
}: {
  docPath: string | null;
  docText: () => string;
  onClose: () => void;
}) {
  const [rows, setRows] = useState<ReportRow[] | null>(null);
  const [expected, setExpected] = useState("");
  const [open, setOpen] = useState<string | null>(null);
  const [state, setState] = useState<
    | { kind: "editing" }
    | { kind: "sending" }
    | { kind: "failed"; error: string }
    | { kind: "sent"; id: string }
  >({ kind: "editing" });
  const input = useRef<HTMLInputElement>(null);

  // Gathered once, as the dialog opens: the screenshot shows the window before it.
  useEffect(() => {
    let current = true;
    const text = docText();
    void anur
      .call("report:prepare", { path: docPath, text })
      .then((p: Response<"report:prepare">) => {
        if (current)
          setRows(
            reportRows({ path: docPath, text }, p, {
              screen: `${String(window.innerWidth)}×${String(window.innerHeight)}`,
            }),
          );
      });
    return () => {
      current = false;
    };
  }, [docPath, docText]);

  useEffect(() => {
    if (state.kind !== "sent") return;
    const t = setTimeout(onClose, 10_000);
    return () => {
      clearTimeout(t);
    };
  }, [state, onClose]);

  const send = () => {
    if (!rows || state.kind === "sending") return;
    setState({ kind: "sending" });
    void anur.call("report:send", { expected, files: rows.flatMap((r) => r.files) }).then((r) => {
      setState(r.kind === "sent" ? { kind: "sent", id: r.id } : r);
    });
  };

  if (state.kind === "sent")
    return (
      <div className="report-sent" role="status">
        Bug report sent, {state.id}
        <button
          type="button"
          onClick={() => {
            void anur.call("clipboard:write", { text: state.id });
          }}
        >
          Copy id
        </button>
      </div>
    );

  return (
    <div
      className="report-scrim"
      onPointerDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className="report-dialog"
        role="dialog"
        aria-label="Report a bug"
        onKeyDown={(e) => {
          if (e.key === "Escape") {
            e.preventDefault();
            onClose();
          }
        }}
      >
        <h2>Report a bug</h2>
        <p className="report-sub">What went wrong, in a line, helps us most.</p>
        <input
          autoComplete="off"
          ref={input}
          className="report-line"
          autoFocus
          value={expected}
          maxLength={500}
          placeholder="What did you expect? (optional)"
          aria-label="What did you expect? (optional)"
          onChange={(e) => {
            setExpected(e.target.value);
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter") send();
          }}
        />
        <h3>What's sent</h3>
        {rows === null ? (
          <p className="report-wait">Gathering…</p>
        ) : (
          rows.map((r) => (
            <div key={r.key}>
              <div className="report-row">
                {r.mark === "shot" && "image" in r.look ? (
                  <img className="report-shot" src={r.look.image} alt="" />
                ) : (
                  <span className="report-mark">{r.mark}</span>
                )}
                <span className="report-what">
                  {r.label}
                  <small>{r.detail}</small>
                </span>
                <span className="report-size">{sizeLabel(rowBytes(r))}</span>
                <button
                  type="button"
                  className="report-look"
                  onClick={() => {
                    setOpen((o) => (o === r.key ? null : r.key));
                  }}
                >
                  {open === r.key ? "Hide" : "Look"}
                </button>
              </div>
              {open === r.key ? (
                "image" in r.look ? (
                  <img className="report-peek-image" src={r.look.image} alt="The screenshot" />
                ) : (
                  <pre className="report-peek">{r.look.text}</pre>
                )
              ) : null}
            </div>
          ))
        )}
        {state.kind === "failed" ? (
          <p className="report-error">Couldn't send it: {state.error}</p>
        ) : null}
        <div className="report-foot">
          <span className="report-priv">
            Only the Anur team sees it. Deleted after {KEEP_DAYS} days.
          </span>
          <button type="button" className="report-btn" onClick={onClose}>
            Cancel
          </button>
          <button
            type="button"
            className="report-btn primary"
            disabled={rows === null || state.kind === "sending"}
            onClick={send}
          >
            {state.kind === "sending"
              ? "Sending…"
              : state.kind === "failed"
                ? "Send again"
                : "Send"}
          </button>
        </div>
      </div>
    </div>
  );
}
