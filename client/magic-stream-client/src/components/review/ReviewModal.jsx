import { useState } from "react";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import {
  faFilm,
  faTrashCan,
  faTriangleExclamation,
} from "@fortawesome/free-solid-svg-icons";
import Dialog from "../common/Dialog";
import "../../styling/Reviews.css";
import StarRating from "./StarRating";
import {
  RATING_SCALE,
  REVIEW_MAX_LENGTH,
  formatCount,
  ratingInfo,
} from "../../utils/ratingScale";
import {
  apiErrorMessage,
  useDeleteReview,
  useMyReview,
  useSaveReview,
} from "../../hook/UseReviews";

/**
 * Write / edit / delete the logged-in user's review of one movie.
 * Rating is required, text is optional (max 2,000 characters).
 * Calls onDone("saved" | "created" | "deleted") after a successful change.
 */
export default function ReviewModal(props) {
  const { data: mine, isLoading } = useMyReview(props.imdbId);

  if (isLoading) {
    return (
      <Dialog
        title="Your review"
        subtitle={props.title}
        media={<Poster src={props.poster} />}
        onRequestClose={props.onClose}
      >
        <div className="rv-modal-loading">
          <span className="rv-spinner" aria-label="Loading your review" />
        </div>
      </Dialog>
    );
  }

  // The form is mounted only once the existing review (if any) is known, so it can be
  // initialised from it directly.
  return <ReviewForm {...props} mine={mine ?? null} />;
}

function Poster({ src }) {
  return (
    <div className="rv-dialog-poster">
      {src ? <img src={src} alt="" /> : <FontAwesomeIcon icon={faFilm} />}
    </div>
  );
}

function ReviewForm({
  imdbId,
  title,
  poster,
  year,
  onClose,
  onDone,
  startWithDelete = false,
  mine,
}) {
  const save = useSaveReview(imdbId);
  const remove = useDeleteReview(imdbId);

  const [rating, setRating] = useState(mine?.rating ?? 0);
  const [preview, setPreview] = useState(0);
  const [text, setText] = useState(mine?.text ?? "");
  // null | "delete" | "discard": an inline confirmation replaces the footer actions
  const [confirm, setConfirm] = useState(
    startWithDelete && mine ? "delete" : null,
  );
  const [error, setError] = useState("");

  const isEdit = Boolean(mine);
  const busy = save.isPending || remove.isPending;
  const length = [...text].length; // count characters like the server does (emoji = 1)
  const tooLong = length > REVIEW_MAX_LENGTH;
  const dirty =
    rating !== (mine?.rating ?? 0) || text.trim() !== (mine?.text ?? "").trim();
  const canSave = rating > 0 && !tooLong && dirty && !busy;

  const shown = ratingInfo(preview || rating);

  const requestClose = () => {
    if (busy) return;
    if (dirty && confirm !== "discard") {
      setConfirm("discard");
      return;
    }
    onClose();
  };

  const handleSave = async (e) => {
    e?.preventDefault();
    if (!canSave) return;
    setError("");
    try {
      await save.mutateAsync({ rating, text: text.trim() });
      onDone?.(isEdit ? "saved" : "created");
      onClose();
    } catch (err) {
      setError(
        apiErrorMessage(err, "Couldn't save your review. Please try again."),
      );
    }
  };

  const handleDelete = async () => {
    setError("");
    try {
      await remove.mutateAsync();
      onDone?.("deleted");
      onClose();
    } catch (err) {
      setConfirm(null);
      setError(
        apiErrorMessage(err, "Couldn't delete your review. Please try again."),
      );
    }
  };

  const media = <Poster src={poster} />;

  let footer;
  if (confirm === "delete") {
    footer = (
      <div className="rv-confirm" role="alertdialog" aria-live="assertive">
        <div className="rv-confirm-text">
          <FontAwesomeIcon icon={faTriangleExclamation} />
          <span>
            <strong>Delete your review?</strong> Your rating will be removed
            from the community score. This can't be undone.
          </span>
        </div>
        <div className="rv-confirm-actions">
          <button
            type="button"
            className="rv-btn rv-btn-ghost"
            onClick={() => setConfirm(null)}
            disabled={busy}
            autoFocus
          >
            Keep it
          </button>
          <button
            type="button"
            className="rv-btn rv-btn-danger"
            onClick={handleDelete}
            disabled={busy}
          >
            {remove.isPending ? "Deleting…" : "Delete review"}
          </button>
        </div>
      </div>
    );
  } else if (confirm === "discard") {
    footer = (
      <div className="rv-confirm" role="alertdialog" aria-live="assertive">
        <div className="rv-confirm-text">
          <span>
            <strong>Discard your changes?</strong> What you've written so far
            will be lost.
          </span>
        </div>
        <div className="rv-confirm-actions">
          <button
            type="button"
            className="rv-btn rv-btn-ghost"
            onClick={() => setConfirm(null)}
            autoFocus
          >
            Keep editing
          </button>
          <button
            type="button"
            className="rv-btn rv-btn-danger"
            onClick={onClose}
          >
            Discard
          </button>
        </div>
      </div>
    );
  } else {
    footer = (
      <>
        {isEdit && (
          <button
            type="button"
            className="rv-btn rv-btn-danger-ghost"
            onClick={() => setConfirm("delete")}
            disabled={busy}
          >
            <FontAwesomeIcon icon={faTrashCan} /> Delete
          </button>
        )}
        <div className="dlg-spacer" />
        <button
          type="button"
          className="rv-btn rv-btn-ghost"
          onClick={requestClose}
          disabled={busy}
        >
          Cancel
        </button>
        <button
          type="submit"
          form="rv-review-form"
          className="rv-btn rv-btn-primary"
          disabled={!canSave}
        >
          {save.isPending ? "Saving…" : isEdit ? "Save changes" : "Post review"}
        </button>
      </>
    );
  }

  return (
    <Dialog
      title={isEdit ? "Edit your review" : "Write a review"}
      subtitle={
        <>
          {title}
          {year ? <span className="rv-dim"> · {year}</span> : null}
        </>
      }
      media={media}
      onRequestClose={requestClose}
      footer={footer}
    >
      <form id="rv-review-form" onSubmit={handleSave} noValidate>
        <fieldset className="rv-rate-block">
          <legend className="rv-field-label">
            Your rating <span className="rv-required">Required</span>
          </legend>

          <StarRating
            value={rating}
            onChange={(v) => {
              setRating(v);
              setError("");
            }}
            onPreview={setPreview}
            size={38}
            autoFocus={!startWithDelete}
          />

          <div
            className="rv-rate-feedback"
            aria-live="polite"
            style={shown ? { "--rv-tone": shown.color } : undefined}
          >
            {shown ? (
              <>
                <span
                  key={shown.value}
                  className="rv-rate-emoji"
                  aria-hidden="true"
                >
                  {shown.emoji}
                </span>
                <span>
                  <span className="rv-rate-label">{shown.label}</span>
                  <span className="rv-rate-blurb">{shown.blurb}</span>
                </span>
              </>
            ) : (
              <span className="rv-rate-hint">Tap a star to rate</span>
            )}
          </div>

          {/* <div className="rv-emoji-row" aria-hidden="true">
            {[...RATING_SCALE].reverse().map((r) => (
              <button
                key={r.value}
                type="button"
                tabIndex={-1}
                className={`rv-emoji-chip ${rating === r.value ? "active" : ""}`}
                style={{ "--rv-tone": r.color }}
                onClick={() => setRating(r.value)}
                onMouseEnter={() => setPreview(r.value)}
                onMouseLeave={() => setPreview(0)}
              >
                <span>{r.emoji}</span>
                {r.label}
              </button>
            ))}
          </div> */}
        </fieldset>

        <label className="rv-field-label" htmlFor="rv-review-text">
          Your review <span className="rv-optional">Optional</span>
        </label>
        <textarea
          id="rv-review-text"
          className={`rv-textarea ${tooLong ? "invalid" : ""}`}
          rows={6}
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            setError("");
          }}
          placeholder="What did you think? The story, the performances, that ending… (please keep it spoiler-free)"
          aria-describedby="rv-review-help"
        />
        <div id="rv-review-help" className="rv-help-row">
          <span>
            Skip this to just leave a rating. Ratings without text still count.
          </span>
          <span
            className={`rv-counter ${length > REVIEW_MAX_LENGTH * 0.9 ? "warn" : ""} ${tooLong ? "over" : ""}`}
          >
            {formatCount(length)} / {formatCount(REVIEW_MAX_LENGTH)}
          </span>
        </div>

        {error && (
          <div className="rv-alert" role="alert">
            {error}
          </div>
        )}
      </form>
    </Dialog>
  );
}
