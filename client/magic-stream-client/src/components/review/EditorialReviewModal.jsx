import { useState } from "react";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faWandMagicSparkles } from "@fortawesome/free-solid-svg-icons";
import Dialog from "../common/Dialog";
import "../../styling/Reviews.css";
import { apiErrorMessage, useSaveEditorialReview } from "../../hook/UseReviews";
import { rankingInfoByName } from "../../utils/ratingScale";

/** Admin only: edit the editorial review. The server assigns the editorial ranking from it. */
export default function EditorialReviewModal({ movie, onClose, onDone }) {
  const [text, setText] = useState(movie.admin_review ?? "");
  const [error, setError] = useState("");
  const save = useSaveEditorialReview(movie.imdb_id);

  const dirty = text.trim() !== (movie.admin_review ?? "").trim();
  const current = rankingInfoByName(movie.ranking?.ranking_name);

  const handleSave = async (e) => {
    e.preventDefault();
    if (!text.trim() || !dirty) return;
    setError("");
    try {
      const data = await save.mutateAsync(text.trim());
      onDone?.(data.ranking_name);
      onClose();
    } catch (err) {
      setError(apiErrorMessage(err, "Couldn't update the editorial review."));
    }
  };

  return (
    <Dialog
      title="Editorial review"
      subtitle={movie.title}
      onRequestClose={() => !save.isPending && onClose()}
      footer={
        <>
          <div className="dlg-spacer" />
          <button
            type="button"
            className="rv-btn rv-btn-ghost"
            onClick={onClose}
            disabled={save.isPending}
          >
            Cancel
          </button>
          <button
            type="submit"
            form="rv-editorial-form"
            className="rv-btn rv-btn-primary"
            disabled={!dirty || !text.trim() || save.isPending}
          >
            {save.isPending ? "Analysing & saving…" : "Save & re-rank"}
          </button>
        </>
      }
    >
      <form id="rv-editorial-form" onSubmit={handleSave}>
        <div className="rv-editorial-note">
          <FontAwesomeIcon icon={faWandMagicSparkles} />
          <span>
            The editorial rating is assigned automatically from this review.
            {current && (
              <>
                {" "}
                Currently{" "}
                <strong style={{ color: current.color }}>
                  {current.emoji} {current.label}
                </strong>
                .
              </>
            )}
          </span>
        </div>
        <label className="rv-field-label" htmlFor="rv-editorial-text">
          Review
        </label>
        <textarea
          id="rv-editorial-text"
          className="rv-textarea"
          rows={8}
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="Write the Magic Movies take on this film…"
          autoFocus
        />
        {error && (
          <div className="rv-alert" role="alert">
            {error}
          </div>
        )}
      </form>
    </Dialog>
  );
}
