import { useState } from "react";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faPen, faStar, faUsers } from "@fortawesome/free-solid-svg-icons";
import StarRating from "./StarRating";
import {
  formatCount,
  rankingInfoByName,
  ratingInfo,
} from "../../utils/ratingScale";

/**
 * Side-by-side Editorial and Community ratings shown in the movie hero, with the
 * context-aware "Write a review" / "Edit your review" call to action.
 */
export default function RatingsPanel({
  movie,
  myReview,
  isAdmin,
  onReview,
  onEditEditorial,
  onSeeReviews,
}) {
  const [quoteOpen, setQuoteOpen] = useState(false);

  const editorial = rankingInfoByName(movie.ranking?.ranking_name);
  const community = movie.community_rating;
  const hasCommunity = community?.count > 0;
  const communityInfo = hasCommunity ? ratingInfo(community.average) : null;
  const mine = myReview ? ratingInfo(myReview.rating) : null;

  return (
    <div className="rv-panel">
      {/* Editorial */}
      <section
        className="rv-card rv-card-editorial"
        aria-label="Editorial rating"
      >
        <div className="rv-card-head">
          <span className="rv-eyebrow rv-eyebrow-editorial">
            ✦ Editorial rating
          </span>
          {isAdmin && (
            <button
              type="button"
              className="rv-link-btn"
              onClick={onEditEditorial}
            >
              <FontAwesomeIcon icon={faPen} />{" "}
              {movie.admin_review ? "Edit" : "Write"}
            </button>
          )}
        </div>

        {editorial ? (
          <div className="rv-verdict" style={{ "--rv-tone": editorial.color }}>
            <span className="rv-verdict-emoji" aria-hidden="true">
              {editorial.emoji}
            </span>
            <span className="rv-verdict-label">{editorial.label}</span>
          </div>
        ) : movie.ranking?.ranking_name &&
          movie.ranking.ranking_name !== "Not_Ranked" ? (
          <div className="rv-verdict">
            <span className="rv-verdict-label">
              {movie.ranking.ranking_name}
            </span>
          </div>
        ) : (
          <div className="rv-verdict rv-verdict-empty">Not rated yet</div>
        )}
        <div className="rv-card-sub">Curated by the Magic Movies team</div>

        {movie.admin_review && (
          <blockquote
            className={`rv-quote ${quoteOpen ? "open" : ""}`}
            onClick={() => setQuoteOpen((o) => !o)}
            title={quoteOpen ? "Show less" : "Read the full review"}
          >
            “{movie.admin_review}”
          </blockquote>
        )}
      </section>

      {/* Community */}
      <section
        className="rv-card rv-card-community"
        aria-label="Community rating"
      >
        <div className="rv-card-head">
          <span className="rv-eyebrow">
            <FontAwesomeIcon icon={faUsers} /> Community rating
          </span>
        </div>

        {hasCommunity ? (
          <>
            <div className="rv-score-row">
              <span className="rv-score-num">
                {community.average.toFixed(1)}
              </span>
              <span className="rv-score-of">/5</span>
              <div className="rv-score-side">
                <StarRating value={community.average} size={15} />
                {communityInfo && (
                  <span
                    className="rv-chip"
                    style={{ "--rv-tone": communityInfo.color }}
                  >
                    {communityInfo.emoji}{" "}
                    {community.label || communityInfo.label}
                  </span>
                )}
              </div>
            </div>
            <button
              type="button"
              className="rv-card-sub rv-card-sub-link"
              onClick={onSeeReviews}
            >
              Based on {formatCount(community.count)} user rating
              {community.count === 1 ? "" : "s"}
              {community.review_count > 0 &&
                ` · ${formatCount(community.review_count)} review${community.review_count === 1 ? "" : "s"}`}
            </button>
          </>
        ) : (
          <div className="rv-empty-score">
            <span className="rv-empty-emoji" aria-hidden="true">
              🍿
            </span>
            <div>
              <div className="rv-empty-title">No ratings yet</div>
              <div className="rv-card-sub">Be the first to rate this movie</div>
            </div>
          </div>
        )}

        <div className="rv-cta-row">
          <button
            type="button"
            className={`rv-btn ${myReview ? "rv-btn-outline" : "rv-btn-primary"} rv-btn-cta`}
            onClick={onReview}
          >
            <FontAwesomeIcon icon={myReview ? faPen : faStar} />
            {myReview ? "Edit your review" : "Write a review"}
          </button>
          {mine && (
            <span className="rv-your-rating">
              You rated it{" "}
              <strong style={{ color: mine.color }}>
                {mine.emoji} {mine.label}
              </strong>
            </span>
          )}
        </div>
      </section>
    </div>
  );
}
