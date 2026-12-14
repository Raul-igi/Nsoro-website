// DeleteButton: every delete button in the portal. Pressing it opens a small pop-up that
// asks first; only "Delete" in that pop-up really deletes.
//
// The pop-up is our own rather than the browser's built-in question box, because some
// browsers block that one and answer "Cancel" by themselves, so nothing got deleted.
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { flushSync } from "react-dom";
import { ApiError } from "./api";

export function DeleteButton({
  title,
  text,
  onDelete,
  className = "admin-btn-danger",
  label,
  children,
}: {
  title: string; // the question, e.g. "Delete this photo?"
  text: string; // what will be lost
  onDelete: () => Promise<void>; // does the deleting
  className?: string;
  label?: string; // name for screen readers, when the button only shows a symbol
  children: ReactNode;
}) {
  const [asking, setAsking] = useState(false);
  const button = useRef<HTMLButtonElement | null>(null);

  // Close the pop-up and put the keyboard back on the button that opened it. The pop-up
  // must be gone first (flushSync removes it at once), as it blocks everything behind it.
  function close() {
    flushSync(() => setAsking(false));
    button.current?.focus();
  }

  return (
    <>
      <button
        ref={button}
        type="button"
        onClick={() => setAsking(true)}
        aria-label={label}
        className={className}
      >
        {children}
      </button>
      {asking && (
        <ConfirmDelete
          title={title}
          text={text}
          onDelete={onDelete}
          onClose={close}
        />
      )}
    </>
  );
}

// The pop-up itself: the question, what will be lost, Cancel and Delete.
function ConfirmDelete({
  title,
  text,
  onDelete,
  onClose,
}: {
  title: string;
  text: string;
  onDelete: () => Promise<void>;
  onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement | null>(null);
  const titleId = useId();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  // Open on top of everything. The browser then keeps the keyboard inside the pop-up.
  useEffect(() => {
    dialog.current?.showModal();
  }, []);

  // Delete, then close. If the server refuses, say why and stay open.
  async function confirm() {
    setBusy(true);
    setError("");
    try {
      await onDelete();
      onClose();
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : "Couldn't reach the server. Try again.",
      );
      setBusy(false);
    }
  }

  return (
    <dialog
      ref={dialog}
      aria-labelledby={titleId}
      // Escape closes it, but not halfway through deleting.
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) onClose();
      }}
      // So does a click on the dark area around the card.
      onClick={(e) => {
        if (e.target === e.currentTarget && !busy) onClose();
      }}
      className="m-auto w-[calc(100%-2rem)] max-w-md bg-transparent text-left text-ink backdrop:bg-black/30"
    >
      <div className="admin-card p-6">
        <h2 id={titleId} className="text-lg font-semibold break-words">
          {title}
        </h2>
        <p className="mt-2 text-sm text-slate">{text}</p>
        {error && (
          <p role="alert" className="mt-2 text-sm text-[#b03a2e]">
            {error}
          </p>
        )}
        {/* Cancel comes first, so pressing Enter by accident deletes nothing. */}
        <div className="mt-5 flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            disabled={busy}
            className="admin-btn-quiet"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={confirm}
            disabled={busy}
            className="admin-btn-danger"
          >
            {busy ? "Deleting…" : "Delete"}
          </button>
        </div>
      </div>
    </dialog>
  );
}
