import { useState } from "react";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import {
  faPen,
  faShieldHalved,
  faTrashCan,
} from "@fortawesome/free-solid-svg-icons";
import StarRating from "./StarRating";
import { ratingInfo, timeAgo } from "../../utils/ratingScale";

const LONG_TEXT = 420;

// Stable, pleasant avatar colour per name.
const avatarHue = (name = "") => {
  let h = 0;
  for (const ch of name) h = (h * 31 + ch.codePointAt(0)) % 360;
  return h;
};

const initials = (name = "") =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0].toUpperCase())
    .join("") || "?";

export default function ReviewCard({ review, mine = false, onEdit, onDelete }) {
  const [expanded, setExpanded] = useState(false);
  const info = ratingInfo(review.rating);
  const text = review.text ?? "";
  const isLong = text.length > LONG_TEXT || text.split("\n").length > 6;

  return (
    <article className={`rv-review ${mine ? "rv-review-mine" : ""}`}>
      <header className="rv-review-head">
        <div
          className="rv-avatar"
          style={{ "--rv-hue": avatarHue(review.user_name) }}
          aria-hidden="true"
        >
          {initials(review.user_name)}
        </div>
        <div className="rv-review-who">
          <div className="rv-review-name">
            {mine ? "Your review" : review.user_name}
            {review.is_admin && (
              <span className="rv-badge" title="Magic Movies team">
                <FontAwesomeIcon icon={faShieldHalved} /> Team
              </span>
            )}
          </div>
          <div className="rv-review-meta">
            <time
              dateTime={review.created_at}
              title={new Date(review.created_at).toLocaleString()}
            >
              {timeAgo(review.created_at)}
            </time>
            {review.edited && (
              <span
                title={`Edited ${new Date(review.updated_at).toLocaleString()}`}
              >
                {" "}
                · edited
              </span>
            )}
          </div>
        </div>
        {info && (
          <div className="rv-review-rating">
            <span className="rv-chip" style={{ "--rv-tone": info.color }}>
              {info.emoji} {info.label}
            </span>
            <StarRating value={review.rating} size={12} />
          </div>
        )}
      </header>

      {text ? (
        <>
          <p
            className={`rv-review-text ${isLong && !expanded ? "clamped" : ""}`}
          >
            {text}
          </p>
          {isLong && (
            <button
              type="button"
              className="rv-link-btn rv-read-more"
              onClick={() => setExpanded((e) => !e)}
              aria-expanded={expanded}
            >
              {expanded ? "Show less" : "Read more"}
            </button>
          )}
        </>
      ) : (
        mine && (
          <p className="rv-review-text rv-dim">
            You left a rating without a written review.
          </p>
        )
      )}

      {mine && (
        <div className="rv-review-actions">
          <button
            type="button"
            className="rv-btn rv-btn-sm rv-btn-ghost"
            onClick={onEdit}
          >
            <FontAwesomeIcon icon={faPen} /> Edit
          </button>
          <button
            type="button"
            className="rv-btn rv-btn-sm rv-btn-danger-ghost"
            onClick={onDelete}
          >
            <FontAwesomeIcon icon={faTrashCan} /> Delete
          </button>
        </div>
      )}
    </article>
  );
}

export function ReviewSkeleton() {
  return (
    <div className="rv-review rv-skeleton" aria-hidden="true">
      <div className="rv-review-head">
        <div className="rv-avatar rv-skel" />
        <div className="rv-review-who">
          <div className="rv-skel rv-skel-line" style={{ width: 120 }} />
          <div
            className="rv-skel rv-skel-line"
            style={{ width: 70, marginTop: 6 }}
          />
        </div>
      </div>
      <div
        className="rv-skel rv-skel-line"
        style={{ width: "92%", marginTop: 14 }}
      />
      <div
        className="rv-skel rv-skel-line"
        style={{ width: "76%", marginTop: 8 }}
      />
    </div>
  );
}
