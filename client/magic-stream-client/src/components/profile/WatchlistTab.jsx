import { useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import {
  faCircleMinus,
  faEye,
  faEyeSlash,
  faFilm,
  faMagnifyingGlass,
  faPlus,
} from "@fortawesome/free-solid-svg-icons";
import {
  useAddToWatchlist,
  useRemoveFromWatchlist,
  useToggleWatched,
  useWatchlists,
} from "../../hook/UseWatchlists";
import useDebounce from "../../hook/UseDebounce";
import { fetchMovie, fetchMovieSuggestions } from "../home/GetMovieServices";
import { apiError } from "../../hook/UseProfile";

/** Search a movie and add it to one of the user's watchlists without leaving the page. */
function AddMovieBar({ lists, defaultListId, onToast }) {
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [listId, setListId] = useState(defaultListId ?? lists[0]?.id);
  const [adding, setAdding] = useState(null);
  const [error, setError] = useState("");
  const add = useAddToWatchlist();
  const inputRef = useRef(null);
  const debounced = useDebounce(query.trim(), 300);

  const { data: suggestions = [], isFetching } = useQuery({
    queryKey: ["movie-suggestions", debounced],
    queryFn: () => fetchMovieSuggestions(debounced),
    enabled: debounced.length >= 3,
    staleTime: 10 * 60 * 1000,
  });

  const targetId = defaultListId ?? listId;
  const target = lists.find((l) => String(l.id) === String(targetId));

  const pick = async (s) => {
    if (!target) return;
    setError("");
    if (target.movies?.some((m) => m.imdb_id === s.imdb_id)) {
      setError(`${s.title} is already in ${target.name}.`);
      return;
    }
    setAdding(s.imdb_id);
    try {
      const movie = await fetchMovie(s.imdb_id);
      await add.mutateAsync({
        listId: target.id,
        movie: {
          imdb_id: movie.imdb_id,
          title: movie.title,
          poster: movie.poster_path,
          youtube_id: movie.youtube_id,
          year: movie.release_date?.split("-")[0] ?? "",
          watched: false,
        },
      });
      onToast(`➕ Added ${movie.title} to ${target.name}`);
      setQuery("");
      setOpen(false);
    } catch (err) {
      setError(apiError(err, "Couldn't add that movie. Please try again."));
    } finally {
      setAdding(null);
    }
  };

  return (
    <div className="pf-addbar">
      <div className="pf-addbar-row">
        <label className="pf-search">
          <FontAwesomeIcon icon={faMagnifyingGlass} />
          <input
            ref={inputRef}
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setOpen(true);
              setError("");
            }}
            onFocus={() => setOpen(true)}
            onBlur={() => setTimeout(() => setOpen(false), 150)}
            onKeyDown={(e) => e.key === "Escape" && setOpen(false)}
            placeholder="Add a movie: search by title…"
            aria-label="Search for a movie to add"
            role="combobox"
            aria-expanded={open && suggestions.length > 0}
            aria-controls="pf-add-suggestions"
          />
        </label>
        {defaultListId == null && lists.length > 1 && (
          <label className="pf-select-wrap">
            <span className="pf-muted">to</span>
            <select
              className="pf-select"
              value={listId}
              onChange={(e) => setListId(e.target.value)}
            >
              {lists.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.name}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>

      {open && debounced.length >= 3 && (
        <ul id="pf-add-suggestions" className="pf-suggest" role="listbox">
          {isFetching && suggestions.length === 0 && (
            <li className="pf-suggest-empty">Searching…</li>
          )}
          {!isFetching && suggestions.length === 0 && (
            <li className="pf-suggest-empty">No movies found</li>
          )}
          {suggestions.map((s) => {
            const inList = target?.movies?.some((m) => m.imdb_id === s.imdb_id);
            return (
              <li key={s.imdb_id} role="option" aria-selected="false">
                <button
                  type="button"
                  className="pf-suggest-item"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => pick(s)}
                  disabled={adding !== null || inList}
                >
                  {s.poster_path ? (
                    <img src={s.poster_path} alt="" />
                  ) : (
                    <FontAwesomeIcon icon={faFilm} />
                  )}
                  <span className="pf-suggest-title">{s.title}</span>
                  <span className="pf-suggest-action">
                    {inList ? (
                      "Added"
                    ) : adding === s.imdb_id ? (
                      "Adding…"
                    ) : (
                      <>
                        <FontAwesomeIcon icon={faPlus} /> Add
                      </>
                    )}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
      {error && (
        <div className="pf-inline-error" role="alert">
          {error}
        </div>
      )}
    </div>
  );
}

export default function WatchlistTab({ onToast }) {
  const { data: lists = [], isLoading, isError, refetch } = useWatchlists();
  const [filter, setFilter] = useState("all");
  const remove = useRemoveFromWatchlist();
  const toggleWatched = useToggleWatched();

  // One entry per (list, movie), newest first.
  const entries = useMemo(() => {
    const rows = [];
    for (const l of lists) {
      if (filter !== "all" && String(l.id) !== String(filter)) continue;
      for (const m of l.movies ?? [])
        rows.push({ ...m, listId: l.id, listName: l.name });
    }
    return rows.sort((a, b) => new Date(b.added_at) - new Date(a.added_at));
  }, [lists, filter]);

  const total = lists.reduce((n, l) => n + (l.movies?.length ?? 0), 0);

  if (isLoading)
    return (
      <div className="pf-grid">
        {Array.from({ length: 6 }, (_, i) => (
          <div key={i} className="pf-tile pf-skel pf-tile-skel" />
        ))}
      </div>
    );

  if (isError) {
    return (
      <div className="pf-empty">
        <span aria-hidden="true">⚠️</span>
        <p>We couldn't load your watchlists.</p>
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

  if (lists.length === 0) {
    return (
      <div className="pf-empty">
        <span aria-hidden="true">📋</span>
        <p>
          You don't have any watchlists yet. Create one to start saving movies.
        </p>
        <Link to="/watchlist" className="pf-btn pf-btn-primary">
          <FontAwesomeIcon icon={faPlus} /> Create a watchlist
        </Link>
      </div>
    );
  }

  return (
    <>
      {/* add the "All" filter at the start of the list array in order to render the filter buttons */}
      <div className="pf-chips" role="tablist" aria-label="Filter by watchlist">
        {[{ id: "all", name: "All", movies: { length: total } }, ...lists].map(
          (l) => (
            <button
              key={l.id}
              type="button"
              role="tab"
              aria-selected={String(filter) === String(l.id)}
              className={`pf-chip-btn ${String(filter) === String(l.id) ? "active" : ""}`}
              onClick={() => setFilter(l.id)}
            >
              {l.name}{" "}
              <span className="pf-chip-count">{l.movies?.length ?? 0}</span>
            </button>
          ),
        )}
        <Link to="/watchlist" className="pf-link pf-chips-manage">
          Manage lists
        </Link>
      </div>

      <AddMovieBar
        key={filter}
        lists={lists}
        defaultListId={filter === "all" ? null : filter}
        onToast={onToast}
      />

      {entries.length === 0 ? (
        <div className="pf-empty">
          <span aria-hidden="true">🎬</span>
          <p>This list is empty. Search above to add a movie.</p>
        </div>
      ) : (
        <ul className="pf-grid" role="list">
          {entries.map((m) => (
            <li key={`${m.listId}-${m.imdb_id}`} className="pf-tile">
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
                {m.watched && <span className="pf-card-badge">Watched</span>}
              </Link>
              <div className="pf-tile-body">
                <Link
                  to={`/movie/detail/${m.imdb_id}`}
                  className="pf-tile-title"
                >
                  {m.title}
                </Link>
                <div className="pf-tile-meta">
                  {m.year}
                  {filter === "all" && (
                    <span className="pf-tile-list">{m.listName}</span>
                  )}
                </div>
                <div className="pf-tile-actions">
                  <button
                    type="button"
                    className={`pf-icon-btn ${m.watched ? "on" : ""}`}
                    onClick={() =>
                      toggleWatched.mutate({
                        listId: m.listId,
                        imdbId: m.imdb_id,
                        watched: !m.watched,
                      })
                    }
                    aria-label={
                      m.watched
                        ? `Mark ${m.title} as unwatched`
                        : `Mark ${m.title} as watched`
                    }
                    title={m.watched ? "Mark as unwatched" : "Mark as watched"}
                  >
                    <FontAwesomeIcon icon={m.watched ? faEye : faEyeSlash} />
                  </button>
                  <button
                    type="button"
                    className="pf-icon-btn danger"
                    onClick={() => {
                      remove.mutate({ listId: m.listId, imdbId: m.imdb_id });
                      onToast(`Removed ${m.title} from ${m.listName}`);
                    }}
                    aria-label={`Remove ${m.title} from ${m.listName}`}
                    title={`Remove from ${m.listName}`}
                  >
                    <FontAwesomeIcon icon={faCircleMinus} />
                  </button>
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
