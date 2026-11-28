import { useState } from "react";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faPen, faStar, faXmark } from "@fortawesome/free-solid-svg-icons";
import StarRating from "./StarRating";
import ReviewCard, { ReviewSkeleton } from "./ReviewCard";
import { useMovieReviews } from "../../hook/UseReviews";
import { RATING_SCALE, formatCount, ratingInfo } from "../../utils/ratingScale";

const SORTS = [
  { value: "recent", label: "Most recent" },
  { value: "highest", label: "Highest rated" },
  { value: "lowest", label: "Lowest rated" },
];

/** Community reviews below the movie hero: summary + distribution, sort/filter, list. */
export default function ReviewsSection({
  movie,
  myReview,
  onReview,
  onDeleteMine,
}) {
  const [sort, setSort] = useState("recent");
  const [filter, setFilter] = useState(0);

  const community = movie.community_rating;
  const total = community?.count ?? 0;
  const info = total ? ratingInfo(community.average) : null;

  const {
    data,
    isLoading,
    isError,
    refetch,
    fetchNextPage,
    hasNextPage,
    isFetchingNextPage,
  } = useMovieReviews(movie.imdb_id, { sort, rating: filter });

  // Your own review is pinned at the top, so leave it out of the list below.
  const reviews = (data?.pages ?? [])
    .flatMap((p) => p.reviews)
    .filter((r) => r.id !== myReview?.id);
  const matching = data?.pages?.[0]?.total ?? 0;

  const toggleFilter = (value) => setFilter((f) => (f === value ? 0 : value));

  return (
    <section
      id="reviews"
      className="rv-section"
      aria-labelledby="rv-section-title"
    >
      <div className="rv-section-head">
        <div>
          <h2 id="rv-section-title" className="rv-section-title">
            Community reviews
          </h2>
          <p className="rv-section-sub">
            {total
              ? `${formatCount(total)} rating${total === 1 ? "" : "s"} · ${formatCount(community.review_count ?? 0)} written review${community.review_count === 1 ? "" : "s"}`
              : "What did you think of it? Reviews from Magic Movies members appear here."}
          </p>
        </div>
        <button
          type="button"
          className={`rv-btn ${myReview ? "rv-btn-outline" : "rv-btn-primary"}`}
          onClick={onReview}
        >
          <FontAwesomeIcon icon={myReview ? faPen : faStar} />
          {myReview ? "Edit your review" : "Write a review"}
        </button>
      </div>

      <div className={`rv-section-grid ${total ? "" : "is-empty"}`}>
        {/* Summary + distribution */}
        {total > 0 && (
          <aside className="rv-summary" aria-label="Rating breakdown">
            <div className="rv-summary-score">
              <span className="rv-summary-num">
                {community.average.toFixed(1)}
              </span>
              <div>
                <StarRating value={community.average} size={18} />
                <div
                  className="rv-summary-label"
                  style={{ color: info?.color }}
                >
                  {info?.emoji} {community.label}
                </div>
              </div>
            </div>
            <div className="rv-card-sub">
              {formatCount(total)} total ratings
            </div>

            <ul className="rv-bars">
              {RATING_SCALE.map((r) => {
                const count = community.distribution?.[r.value] ?? 0;
                const pct = total ? Math.round((count / total) * 100) : 0;
                return (
                  <li key={r.value}>
                    <button
                      type="button"
                      className={`rv-bar ${filter === r.value ? "active" : ""}`}
                      onClick={() => toggleFilter(r.value)}
                      aria-pressed={filter === r.value}
                      aria-label={`${r.label}: ${count} ratings (${pct}%). Show only ${r.value}-star reviews`}
                      style={{ "--rv-tone": r.color }}
                    >
                      <span className="rv-bar-label">
                        <span aria-hidden="true">{r.emoji}</span> {r.label}
                      </span>
                      <span className="rv-bar-track">
                        <span
                          className="rv-bar-fill"
                          style={{ width: `${pct}%` }}
                        />
                      </span>
                      <span className="rv-bar-pct">{pct}%</span>
                    </button>
                  </li>
                );
              })}
            </ul>
            <p className="rv-summary-hint">Tap a bar to filter reviews</p>
          </aside>
        )}

        {/* List */}
        <div className="rv-list-col">
          {myReview && (
            <ReviewCard
              review={myReview}
              mine
              onEdit={onReview}
              onDelete={onDeleteMine}
            />
          )}

          {(total > 0 || filter !== 0) && (
            <div className="rv-toolbar">
              <div className="rv-toolbar-left">
                {filter !== 0 ? (
                  <button
                    type="button"
                    className="rv-filter-pill"
                    onClick={() => setFilter(0)}
                  >
                    {ratingInfo(filter)?.emoji} {ratingInfo(filter)?.label} only
                    <FontAwesomeIcon icon={faXmark} />
                  </button>
                ) : (
                  <span className="rv-dim">
                    {formatCount(matching)} written review
                    {matching === 1 ? "" : "s"}
                  </span>
                )}
              </div>
              <label className="rv-sort">
                <span className="rv-dim">Sort</span>
                <select value={sort} onChange={(e) => setSort(e.target.value)}>
                  {SORTS.map((s) => (
                    <option key={s.value} value={s.value}>
                      {s.label}
                    </option>
                  ))}
                </select>
              </label>
            </div>
          )}

          {isLoading ? (
            <>
              <ReviewSkeleton />
              <ReviewSkeleton />
            </>
          ) : isError ? (
            <div className="rv-empty-list">
              <p>We couldn't load reviews right now.</p>
              <button
                type="button"
                className="rv-btn rv-btn-ghost"
                onClick={() => refetch()}
              >
                Try again
              </button>
            </div>
          ) : reviews.length === 0 ? (
            !myReview || filter !== 0 ? (
              <div className="rv-empty-list">
                <span className="rv-empty-emoji" aria-hidden="true">
                  {filter ? ratingInfo(filter)?.emoji : "✍️"}
                </span>
                {filter ? (
                  <p>
                    No {ratingInfo(filter)?.label.toLowerCase()} reviews yet.
                  </p>
                ) : total > 0 ? (
                  <p>
                    People have rated this movie, but nobody has written a
                    review yet.
                  </p>
                ) : (
                  <p>No reviews yet. Be the first to share what you thought!</p>
                )}
                {!myReview && (
                  <button
                    type="button"
                    className="rv-btn rv-btn-primary"
                    onClick={onReview}
                  >
                    <FontAwesomeIcon icon={faStar} /> Write a review
                  </button>
                )}
              </div>
            ) : null
          ) : (
            <>
              {reviews.map((r) => (
                <ReviewCard key={r.id} review={r} />
              ))}
              {hasNextPage && (
                <button
                  type="button"
                  className="rv-btn rv-btn-ghost rv-load-more"
                  onClick={() => fetchNextPage()}
                  disabled={isFetchingNextPage}
                >
                  {isFetchingNextPage ? "Loading…" : "Show more reviews"}
                </button>
              )}
            </>
          )}
        </div>
      </div>
    </section>
  );
}
