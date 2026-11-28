import { useId, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faMagnifyingGlass } from "@fortawesome/free-solid-svg-icons";
import Dialog from "../common/Dialog";
import SearchBar from "../home/SearchBar";
import SuggestionsDropdown from "../home/SuggestionsDropdown";
import SearchedMovies from "../movie/SearchedMovies";
import useDebounce from "../../hook/UseDebounce";
import { fetchMovieSuggestions, fetchMovies } from "../home/GetMovieServices";
import "../../styling/SearchSuggestion.css";

/**
 * Navbar movie search, built on the shared Dialog.
 * Mount it only while open: closing unmounts it, which also resets the query.
 *
 * Keyboard: ↑/↓ move through suggestions, Enter picks one (or runs the typed search),
 * Esc hides the suggestions first and closes the dialog on the second press.
 */
export default function SearchDialog({ onClose }) {
  const inputRef = useRef(null);
  const listId = useId();
  const [search, setSearch] = useState("");
  const [showSuggestions, setShowSuggestions] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);

  const debouncedSearch = useDebounce(search, 500);
  const trimmedSearch = debouncedSearch.trim();

  const { data: searchedMovies, isLoading } = useQuery({
    queryKey: ["searchedMovies", trimmedSearch],
    queryFn: () => fetchMovies({ search: trimmedSearch }),
    enabled: trimmedSearch.length >= 2,
    staleTime: 1000 * 60 * 5,
    refetchOnWindowFocus: false,
  });

  const { data: suggestions = [] } = useQuery({
    queryKey: ["movie-suggestions", debouncedSearch],
    queryFn: () => fetchMovieSuggestions(debouncedSearch),
    enabled: debouncedSearch.length >= 2,
    staleTime: 1000 * 60 * 10,
  });

  const suggestionsVisible = showSuggestions && suggestions.length > 0;

  const updateSearch = (value) => {
    setSearch(value);
    setActiveIndex(-1);
  };

  const pickSuggestion = (title) => {
    updateSearch(title);
    setShowSuggestions(false);
    inputRef.current?.focus();
  };

  const handleKeyDown = (e) => {
    if (e.key === "Escape" && suggestionsVisible) {
      // first Esc only hides the suggestions; the Dialog handles the next one
      e.stopPropagation();
      setShowSuggestions(false);
      setActiveIndex(-1);
      return;
    }
    if (!suggestionsVisible) {
      if (e.key === "ArrowDown" && suggestions.length > 0 && search.trim().length >= 2) {
        e.preventDefault();
        setShowSuggestions(true);
        setActiveIndex(0);
      }
      return;
    }
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActiveIndex((i) => (i + 1) % suggestions.length);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActiveIndex((i) => (i <= 0 ? suggestions.length - 1 : i - 1));
    } else if (e.key === "Enter") {
      e.preventDefault();
      if (activeIndex >= 0) pickSuggestion(suggestions[activeIndex].title);
      else setShowSuggestions(false);
    }
  };

  const typedEnough = search.trim().length >= 2;
  // results lag the input by the debounce; treat that gap as loading too
  const waiting = typedEnough && (search.trim() !== trimmedSearch || isLoading);

  return (
    <Dialog
      title="Search movies"
      hideTitle
      placement="top"
      size="xl"
      className="search-dialog"
      bodyClassName="search-dialog-body"
      initialFocusRef={inputRef}
      onRequestClose={onClose}
      header={
        <div className="search-dialog-field">
          <SearchBar
            search={search}
            setSearch={updateSearch}
            suggestions={suggestions}
            showSuggestions={suggestionsVisible}
            setShowSuggestions={setShowSuggestions}
            inputRef={inputRef}
            onKeyDown={handleKeyDown}
            inputProps={{
              role: "combobox",
              "aria-expanded": suggestionsVisible,
              "aria-controls": `${listId}-list`,
              "aria-autocomplete": "list",
              "aria-activedescendant":
                activeIndex >= 0 ? `${listId}-${activeIndex}` : undefined,
            }}
          />
          {suggestionsVisible && (
            <SuggestionsDropdown
              suggestions={suggestions}
              onSuggestionClick={pickSuggestion}
              activeIndex={activeIndex}
              idPrefix={listId}
              onHover={setActiveIndex}
            />
          )}
        </div>
      }
    >
      {!typedEnough ? (
        <div className="search-dialog-hint">
          <span className="search-dialog-hint-icon" aria-hidden="true">
            <FontAwesomeIcon icon={faMagnifyingGlass} />
          </span>
          <p>Find a movie by its title</p>
          <span>
            Type at least 2 characters · ↑ ↓ to browse suggestions · Esc to
            close
          </span>
        </div>
      ) : waiting ? (
        <div className="sm-wrap" aria-busy="true" aria-label="Loading results">
          <div className="sm-divider">
            <span>Searching…</span>
            <hr />
          </div>
          <div className="sm-track">
            {Array.from({ length: 6 }, (_, i) => (
              <div key={i} className="sm-card sm-skel" />
            ))}
          </div>
        </div>
      ) : (
        <SearchedMovies
          movies={searchedMovies?.movies}
          search={trimmedSearch}
          onSelect={onClose}
        />
      )}
    </Dialog>
  );
}
