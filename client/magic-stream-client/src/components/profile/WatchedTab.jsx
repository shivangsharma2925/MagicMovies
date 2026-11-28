import { useState } from "react";
import { Link } from "react-router-dom";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faFilm, faStar, faTrashCan } from "@fortawesome/free-solid-svg-icons";
import {
  apiError,
  useRemoveFromHistory,
  useWatchHistory,
} from "../../hook/UseProfile";
import { REVIEW_TOASTS } from "../../utils/ratingScale";
import { formatDate } from "../../utils/profileUtils";
import ReviewModal from "../review/ReviewModal";
import ConfirmDialog from "../common/ConfirmDialog";

/** Movies the user marked as watched, newest first, with the date they watched them. */
export default function WatchedTab({ onToast }) {
  const {
    data,
    isLoading,
    isError,
    refetch,
    fetchNextPage,
    hasNextPage,
    isFetchingNextPage,
  } = useWatchHistory();
  const remove = useRemoveFromHistory();
  const [rateTarget, setRateTarget] = useState(null);
  const [removeTarget, setRemoveTarget] = useState(null);

  // Extracts the history array from each page and combines them into one array.
  const items = (data?.pages ?? []).flatMap((p) => p.history);

  if (isLoading) {
    return (
      <div className="pf-grid">
        {Array.from({ length: 6 }, (_, i) => (
          <div key={i} className="pf-tile pf-skel pf-tile-skel" />
        ))}
      </div>
    );
  }

  if (isError) {
    return (
      <div className="pf-empty">
        <span aria-hidden="true">⚠️</span>
        <p>We couldn't load your watched movies.</p>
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

  if (items.length === 0) {
    return (
      <div className="pf-empty">
        <span aria-hidden="true">👀</span>
        <p>
          Nothing here yet. Mark a movie as watched in your watchlist and it
          will appear here.
        </p>
        <Link to="/profile/movies" className="pf-btn pf-btn-ghost">
          Go to my watchlist
        </Link>
      </div>
    );
  }

  const confirmRemove = async () => {
    try {
      // mutateasync is used to execute a mutation created by remove, it returns the promise on which we can use await
      await remove.mutateAsync(removeTarget.imdb_id);
      onToast(`Removed ${removeTarget.title} from your history`);
    } catch (err) {
      onToast(apiError(err, "Couldn't remove that movie."));
    } finally {
      setRemoveTarget(null);
    }
  };

  return (
    <>
      <ul className="pf-grid" role="list">
        {items.map((m) => (
          <li key={m.imdb_id} className="pf-tile">
            <Link
              to={`/movie/detail/${m.imdb_id}`}
              className="pf-tile-poster"
              aria-label={m.title}
            >
              {m.poster ? (
                <img src={m.poster} alt="" loading="lazy" />
              ) : (
                <FontAwesomeIcon icon={faFilm} />
              )}
            </Link>
            <div className="pf-tile-body">
              <Link to={`/movie/detail/${m.imdb_id}`} className="pf-tile-title">
                {m.title}
              </Link>
              <div className="pf-tile-meta">
                <time dateTime={m.watched_at}>
                  Watched {formatDate(m.watched_at)}
                </time>
              </div>
              <div className="pf-tile-actions">
                <button
                  type="button"
                  className="pf-btn pf-btn-sm pf-btn-ghost pf-tile-main-btn"
                  onClick={() => setRateTarget(m)}
                  aria-label={`Rate and review ${m.title}`}
                  title="Rate & review"
                >
                  <FontAwesomeIcon icon={faStar} /> Rate
                </button>
                <button
                  type="button"
                  className="pf-icon-btn danger"
                  onClick={() => setRemoveTarget(m)}
                  aria-label={`Remove ${m.title} from watched history`}
                  title="Remove from history"
                >
                  <FontAwesomeIcon icon={faTrashCan} />
                </button>
              </div>
            </div>
          </li>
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

      {rateTarget && (
        <ReviewModal
          imdbId={rateTarget.imdb_id}
          title={rateTarget.title}
          poster={rateTarget.poster}
          year={rateTarget.year}
          onClose={() => setRateTarget(null)}
          onDone={(kind) => onToast(REVIEW_TOASTS[kind])}
        />
      )}

      {removeTarget && (
        <ConfirmDialog
          title="Remove from watched?"
          message={`${removeTarget.title} will be removed from your watched history. It stays in your watchlists.`}
          confirmLabel="Remove"
          busyLabel="Removing…"
          busy={remove.isPending}
          onConfirm={confirmRemove}
          onCancel={() => setRemoveTarget(null)}
        />
      )}
    </>
  );
}
