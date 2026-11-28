import { useState } from "react";
import { Link } from "react-router-dom";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faFilm, faPen, faTrashCan } from "@fortawesome/free-solid-svg-icons";
import { useMyReviewsList } from "../../hook/UseProfile";
import { REVIEW_TOASTS, ratingInfo, timeAgo } from "../../utils/ratingScale";
import StarRating from "../review/StarRating";
import ReviewModal from "../review/ReviewModal";

function ReviewItem({ review, onEdit, onDelete }) {
  const [expanded, setExpanded] = useState(false);
  const info = ratingInfo(review.rating);
  const movie = review.movie;
  const year = movie?.release_date?.split("-")[0];
  const long = (review.text ?? "").length > 280;

  return (
    <li className="pf-review">
      <Link
        to={`/movie/detail/${review.imdb_id}`}
        className="pf-review-poster"
        aria-label={movie?.title ?? "Movie"}
      >
        {movie?.poster_path ? (
          <img src={movie.poster_path} alt="" loading="lazy" />
        ) : (
          <FontAwesomeIcon icon={faFilm} />
        )}
      </Link>
      <div className="pf-review-body">
        <div className="pf-review-top">
          <Link
            to={`/movie/detail/${review.imdb_id}`}
            className="pf-review-title"
          >
            {movie?.title ?? "Unavailable movie"}
            {year && <span className="pf-muted"> · {year}</span>}
          </Link>
          <span className="pf-muted pf-small">
            {timeAgo(review.updated_at)}
            {review.edited ? " · edited" : ""}
          </span>
        </div>
        <div className="pf-review-rating">
          <StarRating value={review.rating} size={13} />
          {info && (
            <span className="rv-chip" style={{ "--rv-tone": info.color }}>
              {info.emoji} {info.label}
            </span>
          )}
        </div>
        {review.text ? (
          <>
            <p
              className={`pf-review-text ${long && !expanded ? "clamped" : ""}`}
            >
              {review.text}
            </p>
            {long && (
              <button
                type="button"
                className="pf-link pf-small"
                onClick={() => setExpanded((e) => !e)}
                aria-expanded={expanded}
              >
                {expanded ? "Show less" : "Read more"}
              </button>
            )}
          </>
        ) : (
          <p className="pf-review-text pf-muted">
            Rating only, no written review.
          </p>
        )}
        <div className="pf-actions">
          <button
            type="button"
            className="pf-btn pf-btn-sm pf-btn-ghost"
            onClick={onEdit}
          >
            <FontAwesomeIcon icon={faPen} /> Edit
          </button>
          <button
            type="button"
            className="pf-btn pf-btn-sm pf-btn-danger-ghost"
            onClick={onDelete}
          >
            <FontAwesomeIcon icon={faTrashCan} /> Delete
          </button>
        </div>
      </div>
    </li>
  );
}

/** The user's own reviews with edit / delete (both handled by the shared review modal). */
export default function ReviewsTab({ onToast }) {
  const {
    data,
    isLoading,
    isError,
    refetch,
    fetchNextPage,
    hasNextPage,
    isFetchingNextPage,
  } = useMyReviewsList();
  const [modal, setModal] = useState(null); // { review, startWithDelete }

  const reviews = (data?.pages ?? []).flatMap((p) => p.reviews);

  if (isLoading) {
    return (
      <ul className="pf-reviews">
        {[0, 1, 2].map((i) => (
          <li key={i} className="pf-review pf-skel" style={{ height: 120 }} />
        ))}
      </ul>
    );
  }

  if (isError) {
    return (
      <div className="pf-empty">
        <span aria-hidden="true">⚠️</span>
        <p>We couldn't load your reviews.</p>
        <button
          type="button"
          className="pf-btn pf-btn-ghost"
          onClick={() => refetch()}
        >
          Try again
        </button>
      </div>
    );
  }

  if (reviews.length === 0) {
    return (
      <div className="pf-empty">
        <span aria-hidden="true">✍️</span>
        <p>
          You haven't reviewed anything yet. Rate a movie from its page or from
          your watched list.
        </p>
        <Link to="/profile/movies/watched" className="pf-btn pf-btn-ghost">
          Rate something you've watched
        </Link>
      </div>
    );
  }

  return (
    <>
      <ul className="pf-reviews">
        {reviews.map((r) => (
          <ReviewItem
            key={r.id}
            review={r}
            onEdit={() => setModal({ review: r, startWithDelete: false })}
            onDelete={() => setModal({ review: r, startWithDelete: true })}
          />
        ))}
      </ul>

      {hasNextPage && (
        <div className="pf-more">
          <button
            type="button"
            className="pf-btn pf-btn-ghost"
            onClick={() => fetchNextPage()}
            disabled={isFetchingNextPage}
          >
            {isFetchingNextPage ? "Loading…" : "Show more"}
          </button>
        </div>
      )}

      {modal && (
        <ReviewModal
          imdbId={modal.review.imdb_id}
          title={modal.review.movie?.title ?? "Movie"}
          poster={modal.review.movie?.poster_path}
          year={modal.review.movie?.release_date?.split("-")[0]}
          startWithDelete={modal.startWithDelete}
          onClose={() => setModal(null)}
          onDone={(kind) => onToast(REVIEW_TOASTS[kind])}
        />
      )}
    </>
  );
}
