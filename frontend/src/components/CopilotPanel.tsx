import { type FormEvent, useEffect, useRef, useState } from "react";

import type { CopilotConversation, CopilotEntry } from "../lib/copilot";

interface CopilotPanelProps {
  /** The conversation, held above the panel so closing it keeps the talk. */
  conversation: CopilotConversation;
  onClose: () => void;
}

/**
 * The Copilot's overlay: the conversation as plain text, every tool as a
 * step with the result it reached, a write waiting on Confirm or Decline,
 * the muted Loading… line while a turn runs and the error line under it.
 * The panel follows the dialogs' design in both modes (copilot decision 8).
 */
export default function CopilotPanel({
  conversation,
  onClose,
}: CopilotPanelProps) {
  const { entries, pending, running, error, ask, confirm, decline } =
    conversation;
  const [draft, setDraft] = useState("");
  const log = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        onClose();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [onClose]);

  useEffect(() => {
    // Follow the newest line; jsdom has no scrollTo, and a scroll position
    // is the same assignment in a browser.
    const box = log.current;
    if (box) {
      box.scrollTop = box.scrollHeight;
    }
  }, [entries, running, error]);

  const held = running || pending !== null;

  function send(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    ask(draft);
    setDraft("");
  }

  return (
    // The backdrop is a mouse convenience: Escape and Close both keep the
    // conversation, so the element itself carries no semantics.
    <div
      className="copilot-overlay"
      role="presentation"
      onClick={(event) => {
        if (event.target === event.currentTarget) {
          onClose();
        }
      }}
    >
      <section
        className="copilot-panel"
        role="dialog"
        aria-modal="true"
        aria-label="Copilot"
      >
        <header className="copilot-header">
          <h2>Copilot</h2>
          <button
            type="button"
            className="icon-button"
            aria-label="Close"
            onClick={onClose}
          >
            ×
          </button>
        </header>
        <div className="copilot-log" ref={log}>
          {entries.length === 0 ? (
            <p className="muted">
              Ask about the CRM or the books, or ask for a small change.
            </p>
          ) : (
            entries.map((entry, index) => (
              <Entry
                key={`${entry.kind}-${index}`}
                entry={entry}
                onConfirm={confirm}
                onDecline={decline}
              />
            ))
          )}
          {running ? <p className="muted">Loading…</p> : null}
          {error ? (
            <p className="form-error" role="alert">
              {error}
            </p>
          ) : null}
        </div>
        <form className="copilot-composer" onSubmit={send}>
          <input
            aria-label="Ask the Copilot"
            placeholder="Ask the Copilot…"
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            disabled={held}
          />
          <button
            type="submit"
            className="btn btn-primary"
            disabled={held || draft.trim() === ""}
          >
            Send
          </button>
        </form>
      </section>
    </div>
  );
}

function Entry({
  entry,
  onConfirm,
  onDecline,
}: {
  entry: CopilotEntry;
  onConfirm: () => void;
  onDecline: () => void;
}) {
  if (entry.kind === "user") {
    return <p className="copilot-user">{entry.text}</p>;
  }
  if (entry.kind === "answer") {
    // Plain text, exactly as it came: nothing here becomes a link, an image
    // or markup of any kind (copilot decision 4).
    return <p className="copilot-answer">{entry.text}</p>;
  }
  return (
    <div
      className={
        entry.failed ? "copilot-step copilot-step-failed" : "copilot-step"
      }
    >
      <p className="copilot-step-name num">{entry.call.name}</p>
      {entry.awaiting !== undefined ? (
        <>
          <p className="copilot-step-result">{entry.awaiting}</p>
          <div className="copilot-confirm">
            <button
              type="button"
              className="btn btn-primary"
              onClick={onConfirm}
            >
              Confirm
            </button>
            <button type="button" className="btn" onClick={onDecline}>
              Decline
            </button>
          </div>
        </>
      ) : entry.result !== undefined ? (
        <p className="copilot-step-result">{entry.result}</p>
      ) : null}
    </div>
  );
}
