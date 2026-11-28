import { useNavigate } from "react-router-dom";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faCheck, faFilm, faPlus } from "@fortawesome/free-solid-svg-icons";
import Dialog from "../common/Dialog";
import {useWatchlists, useAddToWatchlist, useRemoveFromWatchlist, } from "../../hook/UseWatchlists";
import "../../styling/WatchList.css";

const COLORS = [
  { bg: "rgba(59,130,246,0.18)", text: "var(--tone-blue)" },
  { bg: "rgba(34,197,94,0.18)", text: "var(--tone-green)" },
  { bg: "rgba(234,179,8,0.18)", text: "var(--tone-gold)" },
  { bg: "rgba(168,85,247,0.18)", text: "var(--tone-purple)" },
  { bg: "rgba(239,68,68,0.18)", text: "var(--tone-red)" },
];

export default function AddToWatchlistPicker({ movie, onClose }) {
  const navigate = useNavigate();
  const { data: watchLists = [], isLoading } = useWatchlists();
  const addMutation = useAddToWatchlist();
  const removeMutation = useRemoveFromWatchlist();

  const handleToggle = (list) => {
    const exists = list.movies?.some(m => m.imdb_id === movie.imdb_id);
    if (exists) {
      removeMutation.mutate({ listId: list.id, imdbId: movie.imdb_id });
    } else {
      addMutation.mutate({
        listId: list.id,
        movie: {
          imdb_id: movie.imdb_id,
          title:   movie.title,
          poster:  movie.poster_path,
          youtube_id : movie.youtube_id,
          year:    movie.release_date?.split("-")[0] ?? "",
          watched: false,
        },
      });
    }
  };

  const goCreateList = () => {
    onClose();
    navigate("/watchlist"); // full page handles creation
  };

  const hasLists = !isLoading && watchLists.length > 0;

  return (
    <Dialog
      title="Add to Watchlist"
      subtitle={movie?.title}
      size="sm"
      className="atw-dialog"
      media={
        movie?.poster_path ? (
          <img className="atw-poster" src={movie.poster_path} alt="" />
        ) : (
          <span className="dlg-icon" aria-hidden="true">
            <FontAwesomeIcon icon={faFilm} />
          </span>
        )
      }
      onRequestClose={onClose}
      footer={
        hasLists && (
          <>
            <button type="button" className="dlg-btn dlg-btn-link" onClick={goCreateList}>
              Manage all watchlists →
            </button>
            <div className="dlg-spacer" />
            <button type="button" className="dlg-btn dlg-btn-primary" onClick={onClose}>
              Done
            </button>
          </>
        )
      }
    >
      {isLoading ? (
        <p className="atw-loading">Loading...</p>
      ) : watchLists.length === 0 ? (
        // No lists exist — redirect to full watchlist page
        <div className="atw-empty">
          <div className="atw-empty-icon">
            <FontAwesomeIcon icon={faFilm} />
          </div>
          <p>You don't have any watchlists yet</p>
          <span>Create your first list to start saving movies</span>
          <button type="button" className="dlg-btn dlg-btn-primary" onClick={goCreateList}>
            <FontAwesomeIcon icon={faPlus} /> Create a Watchlist
          </button>
        </div>
      ) : (
        <div className="atw-list" role="group" aria-label="Your watchlists">
          {watchLists.map((list, i) => {
            const c      = COLORS[i % COLORS.length];
            const exists = list.movies?.some(m => m.imdb_id === movie?.imdb_id);
            const isAddingThisList = addMutation.isPending && addMutation.variables?.listId === list.id;
            const isRemovingThisList = removeMutation.isPending && removeMutation.variables?.listId === list.id;
            const isUpdatingThisList = isAddingThisList || isRemovingThisList;
            const count = list.movies?.length ?? 0;

            return (
              <button
                type="button"
                disabled={isUpdatingThisList}
                key={list.id}
                aria-pressed={!!exists}
                className={`atw-item ${exists ? "checked" : ""} ${isUpdatingThisList ? "disabled" : ""}`}
                onClick={() => handleToggle(list)}
              >
                <div className="atw-item-icon" style={{ background: c.bg, color: c.text }}>
                  <FontAwesomeIcon icon={faFilm} />
                </div>
                <span className="atw-item-name">{list.name}</span>
                <span className="atw-item-count">
                  {count} film{count !== 1 ? "s" : ""}
                </span>
                <div className={`atw-checkbox ${exists ? "checked" : ""}`} aria-hidden="true">
                  {exists && <FontAwesomeIcon icon={faCheck} />}
                </div>
              </button>
            );
          })}
        </div>
      )}
    </Dialog>
  );
}
