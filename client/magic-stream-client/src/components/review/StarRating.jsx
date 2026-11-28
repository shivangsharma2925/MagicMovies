import { useState } from "react";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faStar } from "@fortawesome/free-solid-svg-icons";
import { RATING_SCALE } from "../../utils/ratingScale";

const STARS = [1, 2, 3, 4, 5];

/**
 * Display mode (no onChange): shows a possibly fractional value, e.g. 4.4 stars.
 * Input mode (onChange): an accessible radio group with hover preview and arrow keys.
 */
export default function StarRating({
  value = 0,
  onChange,
  onPreview,
  size = 16,
  className = "",
  autoFocus = false,
}) {
  const [hover, setHover] = useState(0);

  if (!onChange) {
    // Each star is filled on its own (0-100%), so gaps between stars never skew a 4.4.
    return (
      <span
        className={`rv-stars rv-stars-display ${className}`}
        style={{ fontSize: size }}
        role="img"
        aria-label={`${value} out of 5 stars`}
      >
        {STARS.map((s) => {
          const fill = Math.max(0, Math.min(1, value - (s - 1))) * 100;
          return (
            <span key={s} className="rv-star">
              <FontAwesomeIcon icon={faStar} />
              {fill > 0 && (
                <span className="rv-star-fill" style={{ width: `${fill}%` }}>
                  <FontAwesomeIcon icon={faStar} />
                </span>
              )}
            </span>
          );
        })}
      </span>
    );
  }

  const shown = hover || value;

  const setPreview = (v) => {
    setHover(v);
    onPreview?.(v);
  };

  const handleKeyDown = (e) => {
    let next = null;
    if (e.key === "ArrowRight" || e.key === "ArrowUp")
      next = Math.min(5, (value || 0) + 1);
    if (e.key === "ArrowLeft" || e.key === "ArrowDown")
      next = Math.max(1, (value || 1) - 1);
    if (e.key === "Home") next = 1;
    if (e.key === "End") next = 5;
    if (next !== null) {
      e.preventDefault();
      onChange(next);
      e.currentTarget.querySelector(`[data-star="${next}"]`)?.focus();
    }
  };

  return (
    <div
      className={`rv-stars rv-stars-input ${className}`}
      style={{ fontSize: size }}
      role="radiogroup"
      aria-label="Your rating"
      onKeyDown={handleKeyDown}
      onMouseLeave={() => setPreview(0)}
    >
      {STARS.map((s) => {
        const info = RATING_SCALE.find((r) => r.value === s);
        const checked = value === s;
        return (
          <button
            key={s}
            type="button"
            data-star={s}
            role="radio"
            aria-checked={checked}
            aria-label={`${s} star${s > 1 ? "s" : ""}, ${info.label}`}
            // roving tabindex: only the selected star (or the first) is a tab stop
            tabIndex={checked || (!value && s === 1) ? 0 : -1}
            autoFocus={autoFocus && (checked || (!value && s === 1))}
            className={`rv-star-btn ${s <= shown ? "on" : ""} ${hover && s <= hover ? "preview" : ""}`}
            onClick={() => onChange(s)}
            onMouseEnter={() => setPreview(s)}
            onFocus={() => onPreview?.(0)}
          >
            <FontAwesomeIcon icon={faStar} />
          </button>
        );
      })}
    </div>
  );
}
