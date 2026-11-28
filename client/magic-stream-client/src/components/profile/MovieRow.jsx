import { Link } from "react-router-dom";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faFilm } from "@fortawesome/free-solid-svg-icons";

/**
 * Horizontal, scrollable row of small movie cards for the profile overview.
 * items: [{ imdb_id, title, poster, year, meta }]
 */
export default function MovieRow({ items }) {
  return (
    <ul className="pf-row" role="list">
      {items.map((m) => (
        <li key={m.key ?? m.imdb_id} className="pf-row-item">
          <Link
            to={`/movie/detail/${m.imdb_id}`}
            className="pf-card"
            title={m.title}
          >
            <span className="pf-card-poster">
              {m.poster ? (
                <img src={m.poster} alt="" loading="lazy" />
              ) : (
                <FontAwesomeIcon icon={faFilm} />
              )}
              {m.badge && <span className="pf-card-badge">{m.badge}</span>}
            </span>
            <span className="pf-card-title">{m.title}</span>
            <span className="pf-card-meta">{m.meta ?? m.year}</span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

export function MovieRowSkeleton({ count = 5 }) {
  return (
    <ul className="pf-row" aria-hidden="true">
      {Array.from({ length: count }, (_, i) => (
        <li key={i} className="pf-row-item">
          <span className="pf-card">
            <span className="pf-card-poster pf-skel" />
            <span className="pf-skel pf-skel-line" style={{ width: "80%" }} />
            <span className="pf-skel pf-skel-line" style={{ width: "45%" }} />
          </span>
        </li>
      ))}
    </ul>
  );
}
