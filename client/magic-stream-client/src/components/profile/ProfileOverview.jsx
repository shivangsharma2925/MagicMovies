import { Link } from "react-router-dom";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import {
  faArrowRight,
  faBookmark,
  faEye,
} from "@fortawesome/free-solid-svg-icons";
import UseAuth from "../../hook/UseAuth";
import { useProfileOverview } from "../../hook/UseProfile";
import { timeAgo } from "../../utils/ratingScale";
import { memberFor } from "../../utils/profileUtils";
import MovieRow, { MovieRowSkeleton } from "./MovieRow";

function Section({ title, icon, action, children }) {
  return (
    <section className="pf-section">
      <div className="pf-section-head">
        <h2 className="pf-section-title">
          <FontAwesomeIcon icon={icon} /> {title}
        </h2>
        {action}
      </div>
      {children}
    </section>
  );
}

function Empty({ emoji, text, cta }) {
  return (
    <div className="pf-empty">
      <span aria-hidden="true">{emoji}</span>
      <p>{text}</p>
      {cta}
    </div>
  );
}

/** Profile dashboard: greeting, recently watched and recently added watchlist movies. */
export default function ProfileOverview() {
  const { auth } = UseAuth();
  const { data, isLoading, isError, refetch } = useProfileOverview();

  const since = memberFor(data?.user?.created_at);

  if (isError) {
    return (
      <div className="pf-panel">
        <Empty
          emoji="⚠️"
          text="We couldn't load your profile right now."
          cta={
            <button
              type="button"
              className="pf-btn pf-btn-ghost"
              onClick={() => refetch()}
            >
              Try again
            </button>
          }
        />
      </div>
    );
  }

  const watched = (data?.recent_watched ?? []).map((m) => ({
    imdb_id: m.imdb_id,
    title: m.title,
    poster: m.poster,
    meta: `Watched ${timeAgo(m.watched_at)}`,
  }));

  const watchlist = (data?.recent_watchlist ?? []).map((m) => ({
    key: `${m.list_id}-${m.imdb_id}`,
    imdb_id: m.imdb_id,
    title: m.title,
    poster: m.poster,
    meta: m.list_name ? `In ${m.list_name}` : m.year,
    badge: m.watched ? "Watched" : null,
  }));

  return (
    <div className="pf-overview">
      <header className="pf-hello">
        <h2>Welcome back, {auth?.first_name ?? "friend"} 👋</h2>
        <p>
          {since ? `Member for ${since}. ` : ""}Here's what you've been watching
          lately.
        </p>
      </header>

      <Section
        title="Recently watched"
        icon={faEye}
        action={
          watched.length > 0 && (
            <Link to="/profile/movies/watched" className="pf-link">
              View all <FontAwesomeIcon icon={faArrowRight} />
            </Link>
          )
        }
      >
        {isLoading ? (
          <MovieRowSkeleton />
        ) : watched.length ? (
          <MovieRow items={watched} />
        ) : (
          <Empty
            emoji="🍿"
            text="Movies you mark as watched in your watchlists will show up here."
            cta={
              <Link to="/watchlist" className="pf-btn pf-btn-ghost">
                Open my watchlist
              </Link>
            }
          />
        )}
      </Section>

      <Section
        title="My watchlist"
        icon={faBookmark}
        action={
          watchlist.length > 0 && (
            <Link to="/watchlist" className="pf-link">
              Go to watchlist <FontAwesomeIcon icon={faArrowRight} />
            </Link>
          )
        }
      >
        {isLoading ? (
          <MovieRowSkeleton />
        ) : watchlist.length ? (
          <MovieRow items={watchlist} />
        ) : (
          <Empty
            emoji="🎬"
            text="Your watchlist is empty. Save movies you want to watch later."
            cta={
              <Link to="/" className="pf-btn pf-btn-primary">
                Discover movies
              </Link>
            }
          />
        )}
      </Section>
    </div>
  );
}
