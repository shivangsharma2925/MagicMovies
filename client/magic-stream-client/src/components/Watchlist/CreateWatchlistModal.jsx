import { useId, useState } from "react";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faBookmark, faPlus } from "@fortawesome/free-solid-svg-icons";
import Dialog from "../common/Dialog";
import { useCreateWatchlist } from "../../hook/UseWatchlists";
import "../../styling/WatchList.css";

export default function CreateWatchlistModal({ onClose }) {
  const formId = useId();
  const inputId = useId();
  const [name, setName] = useState("");
  const [formError, setFormError] = useState("");

  const createMutation = useCreateWatchlist();
  const busy = createMutation.isPending;

  const handleCreate = async (e) => {
    e?.preventDefault();
    const watchlistName = name.trim();

    if (!watchlistName) {
      setFormError("Please enter a watchlist name.");
      return;
    }

    try {
      await createMutation.mutateAsync(watchlistName);
      onClose?.();
    } catch (err) {
      setFormError(
        err?.response?.data?.error || "Couldn't create the watchlist. Please try again.",
      );
    }
  };

  return (
    <Dialog
      title="Create Watchlist"
      subtitle="Save movies into a personal list."
      size="sm"
      busy={busy}
      media={
        <span className="dlg-icon" aria-hidden="true">
          <FontAwesomeIcon icon={faBookmark} />
        </span>
      }
      onRequestClose={onClose}
      footer={
        <>
          <div className="dlg-spacer" />
          <button type="button" className="dlg-btn dlg-btn-ghost" onClick={onClose} disabled={busy}>
            Cancel
          </button>
          {/* lives in the footer but submits the form in the body */}
          <button type="submit" form={formId} className="dlg-btn dlg-btn-primary" disabled={busy}>
            <FontAwesomeIcon icon={faPlus} />
            {busy ? "Creating..." : "Create Watchlist"}
          </button>
        </>
      }
    >
      <form id={formId} onSubmit={handleCreate} noValidate>
        <label className="wl-create-label" htmlFor={inputId}>
          Watchlist name
        </label>

        <input
          id={inputId}
          autoFocus
          className="wl-create-input"
          placeholder="Example: Must Watch"
          value={name}
          aria-invalid={!!formError}
          aria-describedby={formError ? `${inputId}-error` : undefined}
          onChange={(e) => {
            setName(e.target.value);
            setFormError("");
          }}
        />

        {formError && (
          <p id={`${inputId}-error`} className="wl-form-error" role="alert">
            {formError}
          </p>
        )}
      </form>
    </Dialog>
  );
}
