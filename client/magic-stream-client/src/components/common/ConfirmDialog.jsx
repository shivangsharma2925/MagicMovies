import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faTriangleExclamation } from "@fortawesome/free-solid-svg-icons";
import Dialog from "./Dialog";

/**
 * Confirmation for destructive or important actions, built on Dialog.
 * `message` is the main text; `children` can add extra content (e.g. a warning box).
 */
export default function ConfirmDialog({
  title,
  message,
  children,
  confirmLabel = "Confirm",
  busyLabel = "Working…",
  cancelLabel = "Cancel",
  busy = false,
  danger = true,
  icon = danger ? faTriangleExclamation : null,
  onConfirm,
  onCancel,
}) {
  return (
    <Dialog
      title={title}
      size="sm"
      tone={danger ? "danger" : "default"}
      busy={busy}
      media={
        icon && (
          <span className="dlg-icon" aria-hidden="true">
            <FontAwesomeIcon icon={icon} />
          </span>
        )
      }
      onRequestClose={onCancel}
      footer={
        <>
          <div className="dlg-spacer" />
          {/* Focus lands on Cancel so a stray Enter never confirms */}
          <button
            type="button"
            className="dlg-btn dlg-btn-ghost"
            onClick={onCancel}
            disabled={busy}
            autoFocus
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            className={`dlg-btn ${danger ? "dlg-btn-danger" : "dlg-btn-primary"}`}
            onClick={onConfirm}
            disabled={busy}
          >
            {busy ? busyLabel : confirmLabel}
          </button>
        </>
      }
    >
      {message && <p className="dlg-text">{message}</p>}
      {children}
    </Dialog>
  );
}
