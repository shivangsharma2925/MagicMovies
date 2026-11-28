import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faMagnifyingGlass, faXmark } from "@fortawesome/free-solid-svg-icons";

/**
 * Search input with icon + clear button.
 * Extra props (inputRef, onKeyDown, inputProps) let the search dialog wire up
 * focus and keyboard navigation of the suggestion list.
 */
const SearchBar = ({
  search,
  setSearch,
  suggestions = [],
  showSuggestions,
  setShowSuggestions,
  inputRef,
  onKeyDown,
  inputProps = {},
}) => {
  return (
    <div className={`nb-search-box ${showSuggestions ? "search-input-wrapper" : ""}`}>
      <FontAwesomeIcon icon={faMagnifyingGlass} className="nb-search-icon" aria-hidden="true" />
      <input
        ref={inputRef}
        className="search-field"
        type="text"
        placeholder="Search movies..."
        aria-label="Search movies"
        autoComplete="off"
        enterKeyHint="search"
        value={search}
        onFocus={() => {
          if (suggestions.length > 0 && search.trim().length >= 2) {
            setShowSuggestions(true);
          }
        }}
        onChange={(e) => {
          setSearch(e.target.value);
          setShowSuggestions(e.target.value.trim().length >= 2);
        }}
        onKeyDown={onKeyDown}
        {...inputProps}
      />

      {search.length > 0 && (
        <button
          type="button"
          className="nb-search-clear"
          onClick={() => {
            setSearch("");
            setShowSuggestions(false);
            inputRef?.current?.focus();
          }}
          aria-label="Clear search"
        >
          <FontAwesomeIcon icon={faXmark} />
        </button>
      )}
    </div>
  );
};

export default SearchBar;
