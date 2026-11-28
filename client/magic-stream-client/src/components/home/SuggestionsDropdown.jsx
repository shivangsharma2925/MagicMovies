/**
 * Title suggestions shown under the search input.
 * Rendered as a listbox so the arrow keys in the input can move through it
 * (activeIndex + idPrefix are driven by the search dialog).
 */
const SuggestionsDropdown = ({
  suggestions,
  onSuggestionClick,
  activeIndex = -1,
  idPrefix = "suggestion",
  onHover,
}) => {
  if (!suggestions?.length) return null;

  return (
    <ul className="suggestions-dropdown" role="listbox" id={`${idPrefix}-list`} aria-label="Suggestions">
      {suggestions.map((movie, i) => (
        <li
          key={movie.imdb_id}
          id={`${idPrefix}-${i}`}
          role="option"
          aria-selected={i === activeIndex}
          className={`suggestion-item ${i === activeIndex ? "active" : ""}`}
          onMouseDown={(e) => {
            e.preventDefault();
            onSuggestionClick(movie.title);
          }}
          onMouseEnter={() => onHover?.(i)}
        >
          <img src={movie.poster_path} alt="" className="suggestion-poster" loading="lazy" />
          <span className="suggestion-title">{movie.title}</span>
        </li>
      ))}
    </ul>
  );
};

export default SuggestionsDropdown;
