import { Link } from "react-router-dom";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faPlay } from "@fortawesome/free-solid-svg-icons";

/** Horizontal row of search results. `onSelect` runs when a movie is opened (closes the dialog). */
export default function SearchedMovies({ movies = [], search, onSelect }) {
  if (!search || search.trim().length < 2) return null;

  return (
    <div className="sm-wrap" aria-live="polite">
      {movies && movies.length > 0 ? (
        <>
          <div className="sm-divider">
            <span>
              {movies.length} result{movies.length !== 1 ? "s" : ""} for "{search}"
            </span>
            <hr />
          </div>

          <div className="sm-track">
            {movies.map((movie) => (
              <Link
                key={movie._id ?? movie.imdb_id}
                to={`/movie/detail/${movie.imdb_id}`}
                className="sm-card"
                onClick={() => onSelect?.(movie)}
              >
                <div className="sm-poster">
                  <img src={movie.poster_path} alt="" loading="lazy" />
                  <div className="sm-overlay">
                    <div className="sm-play">
                      <FontAwesomeIcon icon={faPlay} />
                    </div>
                  </div>
                </div>
                <div className="sm-info">
                  <div className="sm-title">{movie.title}</div>
                  <div className="sm-year">{movie.release_date?.split("-")[0]}</div>
                </div>
              </Link>
            ))}
          </div>
        </>
      ) : (
        <div className="sm-empty">Uh oh, No movies found for "{search}" !!</div>
      )}
    </div>
  );
}
