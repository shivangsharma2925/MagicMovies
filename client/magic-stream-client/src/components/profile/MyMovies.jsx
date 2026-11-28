import { useCallback, useState } from "react";
import { NavLink, Navigate, useParams } from "react-router-dom";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faBookmark, faEye, faStar } from "@fortawesome/free-solid-svg-icons";
import Toast from "../review/Toast";
import WatchlistTab from "./WatchlistTab";
import WatchedTab from "./WatchedTab";
import ReviewsTab from "./ReviewsTab";

const TABS = [
  {
    id: "watchlist",
    label: "Watchlist",
    icon: faBookmark,
    Component: WatchlistTab,
  },
  { id: "watched", label: "Watched", icon: faEye, Component: WatchedTab },
  { id: "reviews", label: "Reviews", icon: faStar, Component: ReviewsTab },
];

/** Personal movie library: watchlist, watched history and reviews in one place. */
export default function MyMovies() {
  const { tab } = useParams();
  const [toast, setToast] = useState("");
  const clearToast = useCallback(() => setToast(""), []);

  const current = TABS.find((t) => t.id === (tab ?? "watchlist"));
  if (!current) return <Navigate to="/profile/movies" replace />;
  const { Component } = current;

  return (
    <div className="pf-page">
      <header className="pf-page-head">
        <h2>My movies</h2>
        <p>Everything you've saved, watched and reviewed.</p>
      </header>

      <nav className="pf-tabs" aria-label="My movies">
        {TABS.map((t) => (
          <NavLink
            key={t.id}
            to={
              t.id === "watchlist"
                ? "/profile/movies"
                : `/profile/movies/${t.id}`
            }
            end
            // className={() => `pf-tab${t.id === current.id ? " active" : ""}`}
            className={`pf-tab${t.id === current.id ? " active" : ""}`}
            aria-current={t.id === current.id ? "page" : undefined}
          >
            <FontAwesomeIcon icon={t.icon} /> {t.label}
          </NavLink>
        ))}
      </nav>

      <div className="pf-tab-panel">
        <Component onToast={setToast} />
      </div>

      <Toast message={toast} onDone={clearToast} />
    </div>
  );
}
